require "nvchad.mappings"

local map = vim.keymap.set

map("n", ";", ":", { desc = "CMD enter command mode" })
map("i", "jk", "<ESC>")
map("n", "<F9>", "<cmd>NvimTreeToggle<CR>", { desc = "toggle nvimtree" })
map("n", "<C-p>", "<cmd>w<CR><cmd>!python3 %<CR>", { desc = "run current python file" })
