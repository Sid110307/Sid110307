local qas = vim.fn.expand "~/.config/syntax/vim-qas"

return {
  {
    "stevearc/conform.nvim",
    opts = require "configs.conform",
  },

  {
    "neovim/nvim-lspconfig",
    config = function()
      require "configs.lspconfig"
    end,
  },

  {
    "mason-org/mason.nvim",
    opts = {
      ensure_installed = {
        "lua-language-server",
        "stylua",
        "html-lsp",
        "css-lsp",
        "typescript-language-server",
        "prettier",
        "clang-format",
      },
    },
  },

  {
    "nvim-treesitter/nvim-treesitter",
    opts = {
      ensure_installed = { "vim", "lua", "vimdoc", "html", "css", "c", "cpp", "python" },
    },
  },

  {
    "nvim-tree/nvim-tree.lua",
    opts = {
      sort_by = "case_sensitive",
      renderer = { group_empty = true },
      filters = { dotfiles = true },
    },
  },

  { "github/copilot.vim", lazy = false },
  { "andweeb/presence.nvim", event = "VeryLazy" },
  { dir = qas, name = "vim-qas", cond = vim.uv.fs_stat(qas) ~= nil },
}
