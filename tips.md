# Loading screen tips – izvori

Svaki tip je proveren na zvaničnom JetBrains (ili Zed) izvoru, 5. 12. 2026. Kod: `tips.ts`.

| # | Tip | Izvor | Šta tačno piše na izvoru |
|---|-----|-------|---------------------------|
| 1 | Air runs Claude Agent, Codex, Gemini CLI and Junie side by side in one place. | [Air public preview](https://blog.jetbrains.com/air/2026/03/air-launches-as-public-preview-a-new-wave-of-dev-tooling-built-on-26-years-of-experience/) | "Codex, Claude Agent, Gemini CLI, and Junie out of the box", "running them concurrently" |
| 2 | Air can isolate each agent in its own Git worktree or Docker container. | [Air public preview](https://blog.jetbrains.com/air/2026/03/air-launches-as-public-preview-a-new-wave-of-dev-tooling-built-on-26-years-of-experience/) | "Docker containers and Git worktrees" |
| 3 | Air brings no agents of its own: it detects the ones already on your machine. | [Air in IDEs EAP](https://blog.jetbrains.com/ai/2026/10/air-in-ides-eap/) | "ships with no agents installed", "detects agents already installed on your machine" |
| 4 | In a JetBrains IDE with Air, double-tap Ctrl to open the prompt window. | [Air in IDEs EAP](https://blog.jetbrains.com/ai/2026/10/air-in-ides-eap/) | "Double-tap Ctrl from anywhere in the IDE to open a prompt window" |
| 5 | ACP is an open protocol: any ACP agent can plug into JetBrains IDEs and Zed. | [JetBrains × Zed ACP](https://blog.jetbrains.com/ai/2025/10/jetbrains-zed-open-interoperability-for-ai-coding-agents-in-your-ide/), [zed.dev/acp](https://zed.dev/acp) | "an open protocol that lets AI coding agents work inside editors, including JetBrains IDEs" |
| 6 | Find more agents in the ACP Agent Registry, launched by JetBrains and Zed. | [ACP Agent Registry](https://blog.jetbrains.com/ai/2026/01/acp-agent-registry/) | "Together with Zed … we've launched the official ACP Agent Registry" |
| 7 | Since 2025.2 your IDE is an MCP server: Settings \| AI \| MCP Server. | [WebStorm Help: MCP Server](https://www.jetbrains.com/help/webstorm/mcp-server.html) | "Starting with version 2025.2, WebStorm comes with an integrated MCP Server"; Settings \| AI \| MCP Server |
| 8 | Via the IDE's MCP server, agents can run inspections and safe Rename refactorings. | [WebStorm Help: MCP Server](https://www.jetbrains.com/help/webstorm/mcp-server.html) | alati `get_file_problems` (inspekcije) i `rename_refactoring` (menja i reference) |
| 9 | Junie reads the code, writes a plan, makes the change, runs tests, hands you a diff. | [junie.jetbrains.com](https://junie.jetbrains.com/) | "reads the code, writes a plan, makes the change, runs the tests and hands you the diff" |
| 10 | Build your own IDE plugin in Kotlin with the IntelliJ Platform Plugin Template. | [Plugin Template](https://lp.jetbrains.com/intellij-platform-plugin-template), [Plugin SDK](https://plugins.jetbrains.com/docs/intellij/developing-plugins.html) | GitHub template za IntelliJ plugine, Kotlin, CI i objavljivanje na Marketplace |

## Napomene
- Tip 4: izvor kaže "double-tap Ctrl", bez razlike za macOS. Pre demoa proverite u WebStorm-u na Mac-u.
- Tip 7: putanja Settings | AI | MCP Server je iz WebStorm Help-a (verzija 2026.2).
- Izbačeno jer nije potvrđeno ili je zastarelo: Air na Windows/Linux (u martu je pisalo "coming soon"), tačne prečice za MCP/ACP podešavanja.
