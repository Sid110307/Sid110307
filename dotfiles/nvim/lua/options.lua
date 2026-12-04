require "nvchad.options"

local o = vim.o

o.shiftwidth = 4
o.tabstop = 4
o.softtabstop = 4
o.smartindent = true
o.mouse = "a"
o.mousefocus = true

vim.filetype.add { extension = { qas = "qas" } }
