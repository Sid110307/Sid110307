---
title: "Everything That Broke Bringing Up SMP on My x86_64 Kernel"
description: "Page tables, ACPI, x2APIC, timers, error codes, stack alignment and a scheduler that did not know what it was running: the bugs behind getting several CPUs going in Mesh."
publishDate: 2026-12-31
category: Operating Systems
tags:
  - x86-64
  - Kernel
  - SMP
  - APIC
  - ACPI
draft: false
heroImage: ./img/mesh-boot-log.png
heroAlt: Mesh kernel boot log running under QEMU
---

[Mesh](https://github.com/Sid110307/Mesh) already [booted through Limine and started its other processors](../mesh-x86-kernel-bringup/).[^limine][^smp]
A lot of that code worked because the machine it ran on was forgiving. This is a list of the places where it relied on
luck, what each one does when the luck runs out, and the change that fixed it.

![Mesh booting under QEMU with four virtual CPUs](img/mesh-boot-log.png)

## The order things happened in

Several of the problems share one cause: the other CPUs were started too early, before the boot processor had finished
setting itself up.

![Boot order before and after the fixes](img/smp-boot-order.svg)

`SMP::init()` used to run right after the IDT, before CPU 0 had its own per-CPU structure or a configured local APIC.
It now runs last. By then there is a working scheduler, a routed IOAPIC and a calibrated timer for the others to join.[^apic]

## Memory, before any second CPU

### Physical address zero is a valid address

The buddy allocator refused to start if its base was zero:

```cpp
if (buddyBase == 0 || buddySize < FrameAllocator::SMALL_SIZE) // before
if (buddySize < FrameAllocator::SMALL_SIZE)                   // after
```

A memory map is allowed to describe usable memory starting at physical address zero. Using zero as "not set" turns a
valid machine into a boot failure.[^buddy]

### One frame at a time is not a contiguous block

The allocator needs a few physically contiguous pages for its own metadata. It asked for frames one by one and hoped:

```cpp
for (uint64_t i = 0; i < metaPages; ++i)
{
    void* f = FrameAllocator::alloc();
    if (i == 0) metaPhys = reinterpret_cast<uint64_t>(f);
    else if (reinterpret_cast<uint64_t>(f) != metaPhys + i * FrameAllocator::SMALL_SIZE)
        return false; // "Metadata frames are not contiguous"
}
```

`alloc()` returns the first free frame it finds. With no holes near the start of the bitmap that happens to be
contiguous. With one used frame in the middle, the allocator gives up on a machine that has gigabytes free.[^frames]

![Frame bitmap showing a gap breaking repeated single allocations](img/smp-frames.svg)

The fix is to ask for what is needed:

```cpp
uint64_t runStart = 0, runLength = 0;
for (uint64_t index = 0; index < bitmapSize; ++index)
{
    if (bitmap[index / 64] & (1ULL << (index % 64)))
    {
        runLength = 0;
        continue;
    }

    if (!runLength) runStart = index;
    if (++runLength < count) continue;

    for (uint64_t i = runStart; i < runStart + count; ++i) bitmap[i / 64] |= 1ULL << (i % 64);
    freePages -= count;

    return reinterpret_cast<void*>(runStart * SMALL_SIZE);
}
```

Because the metadata can now sit anywhere, the code that marked "the first `metaPages` entries" as reserved also had to
change to mark the pages at `indexFromAddress(metaPhys)`.

### Global constructors never ran

Nothing calls constructors in a freestanding kernel unless you do. `_start` set up a stack and jumped straight into
`kernelMain`, so any global object with a non-trivial constructor held whatever was in memory.[^ctors]

```cpp
extern "C" void (*__init_array_start[])();
extern "C" void (*__init_array_end[])();

extern "C" void runConstructors()
{
    for (auto* p = __init_array_start; p != __init_array_end; ++p) (*p)();
}
```

`boot.asm` now calls it, after clearing the direction flag, before `kernelMain`.

## Starting the other CPUs

### They were not on my page tables

The boot processor builds its own tables and loads `CR3`. That changes one CPU. The application processors still arrive
on whatever Limine gave them, where mappings the kernel made later, such as the local APIC page, do not exist.

![Application processors starting on the bootloader's page tables instead of the kernel's](img/smp-cr3.svg)

The first fix called `Paging::activate()` at the top of `apMain`. The better one does it in the trampoline, before the
CPU touches its new stack:

```nasm
trampoline:
    cli
    cld
    mov rax, [rdi + 24]     ; Limine extra_argument -> ApBootInfo
    mov rbx, rax
    mov ecx, 0xC0000080     ; IA32_EFER
    rdmsr
    or eax, 1 << 11         ; NXE
    wrmsr
    mov rax, [rbx + 16]     ; kernel PML4
    mov cr3, rax
    mov rax, rbx
    mov rsp, [rax + 0]      ; stack lives in kernel-only mappings
    mov edi, [rax + 8]      ; logical CPU id
    call apMain
```

The order matters. The kernel's page tables use the no-execute bit. Until `EFER.NXE` is set, bit 63 in a page table
entry is reserved, and touching such a page is a fault. A CPU that has not loaded an IDT yet cannot handle a fault, so
that ends in a reset.[^amd][^paging]

### "Started" was true too early

```cpp
cpu->started = true;          // before: set first
// ... fill the structure, write the GS base MSR ...

cpu->started = false;         // after: set last
// ... fill the structure, write the GS base MSR ...
__atomic_store_n(&cpu->started, true, __ATOMIC_RELEASE);
```

Another CPU that sees `started` may go on to read the structure or send it an interrupt. With a release store on this
side and an acquire load on the other, seeing the flag means seeing everything written before it.[^gccatomic]

## ACPI

### Reading tables that were never mapped

The parser turned physical addresses into pointers by adding the higher half offset:

```cpp
auto* hdr = reinterpret_cast<SDTHeader*>(phys + hhdm_request.response->offset);
```

That is only an address. Whether anything is mapped there depends on which regions the kernel's own page tables cover,
and firmware tables do not have to be in them. Each table is now mapped twice: the header first, to learn the length,
then the whole thing.[^acpi5]

```cpp
SDTHeader* mapSdt(const uint64_t physical)
{
    const auto* header = static_cast<SDTHeader*>(mapAcpi(physical, sizeof(SDTHeader)));
    if (!header || header->length < sizeof(SDTHeader)) return nullptr;

    return static_cast<SDTHeader*>(mapAcpi(physical, header->length));
}
```

`mapAcpi` also rejects a zero address, absurd lengths and ranges that overflow. These values come from firmware and are
worth distrusting.

### The power management timer has two homes

The FADT can describe the PM timer as a legacy I/O port or as a generic address structure that may point into memory.
Its width is a flag, not the block length:[^acpi4][^acpitimer]

```cpp
const bool is32Bit = (fadt->flags & (1u << 8)) != 0; // TMR_VAL_EXT
```

The code now reads the extended structure only if the table is long enough to contain it, handles both address spaces,
and falls back to the legacy field.

## APIC and timers

### x2APIC ignores your MMIO writes

The local APIC has two interfaces. In xAPIC mode its registers are memory mapped. If firmware leaves it in x2APIC mode,
they are model specific registers instead, and the old loads and stores go nowhere useful.[^sdm][^apic]

![Choosing between MSR and MMIO access for local APIC registers](img/smp-x2apic.svg)

```cpp
void LAPIC::write(const uint32_t reg, const uint32_t value)
{
    uint32_t low, high;

    asm volatile ("rdmsr" : "=a"(low), "=d"(high) : "c"(0x1B));
    if (low & (1u << 10)) asm volatile ("wrmsr" :: "c"(0x800 + reg / 16), "a"(value), "d"(0));
    else lapicRegisters[reg / 4] = value;
}
```

The ID register differs too: xAPIC keeps it in bits 24 to 31, x2APIC uses all 32. So does the interrupt command
register, which becomes a single 64 bit MSR with no delivery status bit to poll.

### A delay loop that could end early, never end, or not run

The old wait had three problems in four lines:

```cpp
if (apicTimerPort == 0 || ticks == 0) return;   // no PM timer: no delay at all
const uint64_t start = LAPIC::timerRead();

if (isApicTimer32Bit) while (LAPIC::timerRead() - start < ticks) asm volatile ("pause");
else while (((LAPIC::timerRead() - start) & 0x00FFFFFFu) < ticks) asm volatile ("pause");
```

In the 32 bit branch, both values are widened to 64 bits, so a wrap makes the difference enormous and the loop exits at
once. With no timer found, calibration measured nothing. With a timer that does not advance, the loop spins for good.

![A 24 bit counter wrapping, with elapsed time accumulated across the wrap](img/smp-pm-timer.svg)

```cpp
uint64_t elapsed = 0, last = LAPIC::timerRead();
const uint64_t mask = isApicTimer32Bit ? 0xFFFFFFFFULL : 0xFFFFFFULL;
uint64_t budget = 100000000;

while (elapsed < ticks)
{
    const uint64_t now = LAPIC::timerRead();
    elapsed += (now - last) & mask;
    last = now;

    if (!--budget) Panic::panic("LAPIC: PM timer did not advance");
    asm volatile ("pause");
}
```

Without a PM timer, calibration now falls back to the old 8254 PIT, which also has a budget.[^pit]

### Mode bits, and whose tick is it

The timer mode in the LVT entry is two bits, 17 and 18. Clearing only bit 17 leaves whatever firmware put in bit 18.
The mask is now `3u << 17`.[^apictimer]

Once every CPU runs its own timer, a single global tick counter advances once per CPU per period, so time runs several
times too fast. Each CPU now counts its own ticks and only CPU 0 advances the global clock.

### There can be more than one IOAPIC

A single global pointer meant each `init` replaced the last. The driver now keeps a list, reads how many inputs each
controller has, masks all of them, and picks the right one for each interrupt. It also writes a redirection entry in a
safe order: mask, then destination, then the unmasked low half.[^ioapic]

```cpp
ioWrite(c, reg, 1u << 16);                                   // masked
ioWrite(c, reg + 1, static_cast<uint32_t>(lapicId) << 24);   // destination
ioWrite(c, reg, low);                                        // live
```

## Interrupts and stacks

### Three exceptions push an error code I was not expecting

With `__attribute__((interrupt))`, the compiler decides from the signature whether to pop an error code before `iretq`.
Vectors 21, 29 and 30 push one. Declared without the parameter, the handler returns with the stack off by eight bytes.[^gccattr][^exceptions]

```cpp
void isr21(const Interrupt::Frame* f)                   // before
void isr21(const Interrupt::Frame* f, const uint64_t e) // after
```

The spurious interrupt vector, `0xFF`, also had no handler at all.

### Fourteen megabytes of stacks for CPUs that do not exist

The interrupt stacks were a static array sized for the maximum CPU count, with seven stacks each:

```cpp
uint8_t istStacks[SMP::MAX_CPUS][7][8192];  // 256 * 7 * 8 KiB
```

![Static stack arrays compared with stacks allocated per present CPU](img/smp-stacks.svg)

Only five stacks are used, and they are now allocated as each CPU is set up:

```cpp
if (!istStackTops[cpuIndex][i])
{
    void* stack = VMM::allocateStack(SMP::SMP_STACK_SIZE);
    if (!stack) Panic::panic("Failed to allocate IST stack");

    istStackTops[cpuIndex][i] = reinterpret_cast<uint64_t>(stack) + FrameAllocator::SMALL_SIZE +
        SMP::SMP_STACK_SIZE;
}
```

## Context switching

### The stack was eight bytes off

The timer stub passed the saved registers to C++ like this:

```nasm
push qword 0
lea rdi, [rsp + 8]
call schedulerTimerIRQ
add rsp, 8
```

The padding was meant to align the stack and did the opposite. The System V ABI wants `rsp` to be a multiple of 16
*before* the `call`, so that it is 8 past a multiple on entry.[^sysv] The stack was already aligned before the padding.

![Stack alignment in the old and new interrupt stubs](img/smp-align.svg)

Mesh is built with `-mgeneral-regs-only`, so no aligned vector instruction has tripped over this yet, but the compiler
is still entitled to assume the alignment.[^gccopt] The new stub does not count pushes at all:

```nasm
cld
mov rdi, rsp        ; pointer to the saved registers
mov r12, rsp        ; r12 is callee saved
and rsp, -16
call schedulerTimerIRQ
mov rsp, r12
```

### The CPU was running something the scheduler did not know about

At the end of setup, the scheduler was told the current task was the idle task. It was not. The CPU was still running
boot code on its boot stack. The first switch would treat that code as the idle task.

![The boot code getting its own task instead of being labelled as idle](img/smp-boot-task.svg)

```cpp
cpu->bootTask.state = Task::TaskState::RUNNING;
cpu->bootTask.priority = 0;
cpu->bootTask.timeSlice = Task::DEFAULT_TIME_SLICE;
cpu->bootTask.ownedCpuId = cpuId;
cpu->currentTask = &cpu->bootTask;
cpu->scheduler->currentTask = cpu->currentTask;
```

### The outgoing task was never saved

The stubs hand the frame pointer to C++, and the handlers ignored it, so a task that was switched out never recorded
where its registers were. With only idle and boot tasks around, nothing showed it. The pointer is now stored before
choosing what runs next:

```cpp
extern "C" uint64_t schedulerTimerIRQ(Interrupt::TimerFrame* frame)
{
    CPU* cpu = CPUManager::getCurrentCPU();
    if (cpu && cpu->schedulerReady && cpu->currentTask)
        cpu->currentTask->context = reinterpret_cast<uint64_t>(frame);
    return Scheduler::onTimerIRQ(cpu ? cpu->scheduler : nullptr);
}
```

## One thing added along the way: TLB shootdown over NMI

Each CPU caches translations. Unmapping a page on one leaves the others able to use the old one. Mesh now asks them to
flush, using a non-maskable interrupt so that a CPU with interrupts disabled still answers:

```cpp
__atomic_store_n(&tlbPending[i], 1u, __ATOMIC_RELEASE);
LAPIC::sendNmi(cpus[i].lapicId);

uint32_t budget = 100000000;
while (__atomic_load_n(&tlbPending[i], __ATOMIC_ACQUIRE) && --budget) asm volatile ("pause");
if (!budget) Panic::panic("Timeout waiting for CPU %u to flush TLB!", i);
```

The flush toggles `CR4.PGE` around a `CR3` reload, because a plain reload keeps global pages.[^tlb][^sdm] The same mechanism stops
the other CPUs during a panic, so they do not keep running over the evidence.

## What I would check first next time

1. Is every CPU on the same page tables, with the same `EFER` bits, before it touches anything?
2. Is every firmware address mapped before it is read?
3. Does the APIC code work in both modes?
4. Does every wait have a way to fail?
5. Do the interrupt signatures match which vectors push error codes?
6. Is the stack aligned at every call from assembly?
7. Does the scheduler's idea of "current" match what the CPU is doing?

## Related

- [Mesh source code](https://github.com/Sid110307/Mesh)
- [Bringing an x86_64 kernel online](../mesh-x86-kernel-bringup/), the boot path from the beginning
- [Other systems programming and developer tools](../../projects/#systems-programming-developer-tools)

[^limine]: *The Limine Boot Protocol*. <https://github.com/limine-bootloader/limine-protocol/blob/trunk/PROTOCOL.md>
[^smp]: "Symmetric Multiprocessing", *OSDev Wiki*. <https://wiki.osdev.org/Symmetric_Multiprocessing>
[^apic]: "APIC", *OSDev Wiki*. <https://wiki.osdev.org/APIC>
[^buddy]: "Buddy memory allocation", *Wikipedia*. <https://en.wikipedia.org/wiki/Buddy_memory_allocation>
[^frames]: "Page Frame Allocation", *OSDev Wiki*. <https://wiki.osdev.org/Page_Frame_Allocation>
[^ctors]: "Calling Global Constructors", *OSDev Wiki*. <https://wiki.osdev.org/Calling_Global_Constructors>
[^amd]: AMD, *AMD64 Architecture Programmer's Manual, Volume 2: System Programming*. <https://docs.amd.com/v/u/en-US/24593_3.43>
[^paging]: "X86 Paging", *OSDev Wiki*. <https://wiki.osdev.org/X86_Paging>
[^gccatomic]: "Built-in Functions for Memory Model Aware Atomic Operations", *Using the GNU Compiler Collection*. <https://gcc.gnu.org/onlinedocs/gcc/_005f_005fatomic-Builtins.html>
[^acpi5]: UEFI Forum, *ACPI Specification 6.5*, chapter 5: ACPI Software Programming Model. <https://uefi.org/specs/ACPI/6.5/05_ACPI_Software_Programming_Model.html>
[^acpi4]: UEFI Forum, *ACPI Specification 6.5*, chapter 4: ACPI Hardware Specification. <https://uefi.org/specs/ACPI/6.5/04_ACPI_Hardware_Specification.html>
[^acpitimer]: "ACPI Timer", *OSDev Wiki*. <https://wiki.osdev.org/ACPI_Timer>
[^sdm]: Intel, *Intel 64 and IA-32 Architectures Software Developer's Manuals*. <https://www.intel.com/content/www/us/en/developer/articles/technical/intel-sdm.html>
[^pit]: "Programmable Interval Timer", *OSDev Wiki*. <https://wiki.osdev.org/Programmable_Interval_Timer>
[^apictimer]: "APIC Timer", *OSDev Wiki*. <https://wiki.osdev.org/APIC_Timer>
[^ioapic]: "IOAPIC", *OSDev Wiki*. <https://wiki.osdev.org/IOAPIC>
[^gccattr]: "x86 Function Attributes", *Using the GNU Compiler Collection*. <https://gcc.gnu.org/onlinedocs/gcc/x86-Function-Attributes.html>
[^exceptions]: "Exceptions", *OSDev Wiki*. <https://wiki.osdev.org/Exceptions>
[^sysv]: *System V Application Binary Interface, AMD64 Architecture Processor Supplement*. <https://gitlab.com/x86-psABIs/x86-64-ABI>
[^gccopt]: "x86 Options", *Using the GNU Compiler Collection*. <https://gcc.gnu.org/onlinedocs/gcc/x86-Options.html>
[^tlb]: "TLB", *OSDev Wiki*. <https://wiki.osdev.org/TLB>
