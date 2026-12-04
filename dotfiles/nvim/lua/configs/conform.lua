local clang_format = { "clang_format" }
local prettier = { "prettier" }

return {
  formatters_by_ft = {
    lua = { "stylua" },
    c = clang_format,
    cpp = clang_format,
    javascript = prettier,
    typescript = prettier,
    json = prettier,
    html = prettier,
    css = prettier,
    markdown = prettier,
  },

  formatters = {
    clang_format = { prepend_args = { "-style=Google" } },
  },
}
