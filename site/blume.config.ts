import { defineConfig } from "blume";
import { cloudflare } from "blume/deploy";

export default defineConfig({
  title: "hyper-blood",
  description: "A web framework for Blood. Write your API once. Get the rest: the server, OpenAPI, MCP tools, a CLI and typed clients",
  // Blume also takes the favicon from this file.
  logo: "/icon.svg",
  basePath: "/docs",
  content: {
    root: "../docs",
  },
  github: {
    owner: "tunnckoCoreHQ",
    repo: "hyper-blood",
    branch: "master",
    dir: "site",
  },
  theme: {
    // The colors of blood-lang.org. The other ones are in theme.css.
    accent: "#ff4258",
    action: "#dc1f3a",
    background: "#0b0607",
    mode: "dark",
    toggle: false,
  },
  markdown: {
    code: {
      theme: { dark: "gruvbox-dark-hard", light: "gruvbox-light-hard" },
    },
  },
  seo: {
    og: {
      palette: {
        accent: "#ff4258",
        background: "#0b0607",
        border: "#4c1f2e",
        foreground: "#fff3ec",
        muted: "#a98d93",
      },
    },
  },
  navigation: {
    actions: [{ href: "/", label: "Docs" }],
  },
  footer: {
    copyright: "Released under the MIT License.",
    links: [{ label: "GitHub", href: "https://github.com/tunnckoCoreHQ/hyper-blood" }],
  },
  agents: {
    llmsTxt: {
      details: "A web framework for Blood. Write your API once. Get the rest: the server, OpenAPI, MCP tools, a CLI and typed clients",
    },
  },
  deployment: cloudflare({
    output: "static",
    site: "https://hyper-blood.wgw.lol",
  }),
});
