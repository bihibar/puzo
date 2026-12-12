import { registerHooks } from "node:module";

// the board imports its modules without extensions, the way Vite resolves them; node needs the .ts
registerHooks({ resolve: (s, ctx, next) => { try { return next(s, ctx); } catch (e) { if (s.startsWith(".")) return next(`${s}.ts`, ctx); throw e; } } });
