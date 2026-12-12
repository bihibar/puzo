import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { draftPlan, routeOfFile, shapeOf, missingLinks } from "../src/routes.mjs";

const dirs = [];
test.after(() => { for (const d of dirs) fs.rmSync(d, { recursive: true, force: true }); });

/** A project in a temp folder: { "path/in/it": "contents" }. */
function project(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "puzo-routes-"));
  dirs.push(dir);
  for (const [f, src] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true });
    fs.writeFileSync(path.join(dir, f), src);
  }
  return dir;
}
const pkg = (...deps) => JSON.stringify({ dependencies: Object.fromEntries(deps.map((d) => [d, "1"])) });
const paths = (files) => draftPlan(project(files)).map((e) => e.path);

test("next app router: groups, dynamic segments, slots, private folders, 404", () => {
  const plan = draftPlan(project({
    "package.json": pkg("next"),
    "app/page.tsx": "",
    "app/(marketing)/about/page.tsx": "",
    "app/blog/[slug]/page.tsx": "",
    "app/settings/profile/page.tsx": "",
    "app/@modal/login/page.tsx": "",
    "app/_lib/page.tsx": "",
    "app/(.)photo/page.tsx": "",
    "app/layout.tsx": "",
    "app/not-found.tsx": "",
  }));
  assert.deepEqual(plan, [
    { project: "App", topic: "Home", name: "Home", path: "/" },
    { project: "App", topic: "About", name: "About", path: "/about" },
    { project: "App", topic: "Blog", name: "Blog detail", path: "/blog/[slug]" },
    { project: "App", topic: "Settings", name: "Profile", path: "/settings/profile" },
    { project: "App", topic: "Errors", name: "Page not found", path: "/puzo-page-that-does-not-exist" },
  ]);
});

test("next app router: only page files are pages", { todo: "app/homepage.tsx drafts /home, app/dashboard/dashboard-page.tsx drafts /dashboard/dashboard-" }, () => {
  assert.deepEqual(paths({ "package.json": pkg("next"), "app/page.tsx": "", "app/dashboard/dashboard-page.tsx": "", "app/homepage.tsx": "" }), ["/"]);
});

test("next pages router beside the app router, without _app, _document and api", () => {
  assert.deepEqual(paths({
    "package.json": pkg("next"),
    "src/app/page.tsx": "",
    "src/pages/index.tsx": "",
    "src/pages/docs/index.tsx": "",
    "src/pages/posts/[id].tsx": "",
    "src/pages/_app.tsx": "",
    "src/pages/_document.tsx": "",
    "src/pages/api/hello.ts": "",
  }), ["/", "/docs", "/posts/[id]"]);
});

test("sveltekit, nuxt and astro file routes", () => {
  assert.deepEqual(paths({ "package.json": pkg("@sveltejs/kit"), "src/routes/+page.svelte": "", "src/routes/(app)/blog/[slug]/+page.svelte": "", "src/routes/+layout.svelte": "" }), ["/", "/blog/[slug]"]);
  assert.deepEqual(paths({ "package.json": pkg("nuxt"), "pages/index.vue": "", "pages/users/[id].vue": "", "pages/_hidden.vue": "" }), ["/", "/users/[id]"]);
  assert.deepEqual(paths({ "package.json": pkg("astro"), "src/pages/index.astro": "", "src/pages/blog/post.md": "", "src/pages/rss.xml.js": "" }), ["/", "/blog/post"]);
});

test("remix flat routes and nested folders", () => {
  assert.deepEqual(paths({
    "package.json": pkg("@remix-run/react"),
    "app/routes/_index.tsx": "",
    "app/routes/users.$id.tsx": "",
    "app/routes/users_.$id.edit.tsx": "",
    "app/routes/_auth.login.tsx": "",
    "app/routes/settings.billing/route.tsx": "",
    "app/routes/api.users.ts": "",
    "app/routes/sitemap[.]xml.tsx": "",
    "app/routes/admin/reports/$year.tsx": "",
  }), ["/", "/login", "/settings/billing", "/users/$id", "/admin/reports/$year", "/users/$id/edit"]);
});

test("react router in code: nested relative paths join their parent, splats are skipped", () => {
  assert.deepEqual(paths({
    "package.json": pkg("react-router-dom"),
    "src/App.tsx": `import { Routes, Route } from "react-router-dom";
      <Routes><Route path="/" element={<Home/>} /><Route path="*" element={<NotFound/>} />
        <Route path="/projects" element={<Layout/>}><Route path=":id" element={<P/>} /><Route path="new" element={<N/>} /></Route>
      </Routes>`,
    "src/App.test.tsx": `import "react-router-dom"; <Route path="/only-in-tests" />`,
  }), ["/", "/projects", "/projects/:id", "/projects/new"]);
});

test("vue router in code", () => {
  assert.deepEqual(paths({
    "package.json": pkg("vue-router"),
    "src/router.js": `import { createRouter } from "vue-router";
      export default createRouter({ routes: [{ path: "/", component: Home }, { path: "/users/:id", component: User }, { path: "/:pathMatch(.*)*", component: NotFound }] });`,
  }), ["/", "/users/:id"]);
});

test("angular routes", () => {
  assert.deepEqual(paths({
    "package.json": pkg("@angular/router"),
    "src/app/app.routes.ts": `import { Routes } from "@angular/router";
      export const routes: Routes = [{ path: "", component: Home }, { path: "settings", component: S }, { path: "**", component: NotFound }];`,
  }), ["/", "/settings"]);
});

test("angular nested children join their parent", { todo: "{ path: 'users', children: [{ path: ':id' }] } drafts /:id, not /users/:id" }, () => {
  assert.deepEqual(paths({
    "package.json": pkg("@angular/router"),
    "src/app/app.routes.ts": `import { Routes } from "@angular/router";
      export const routes: Routes = [{ path: "users", children: [{ path: ":id", component: U }] }];`,
  }), ["/users", "/users/:id"]);
});

test("solid router in code", () => {
  assert.deepEqual(paths({ "package.json": pkg("@solidjs/router"), "src/index.tsx": `import { Router, Route } from "@solidjs/router"; <Route path="/about" component={About} />` }), ["/about"]);
});

test("tanstack file routes", () => {
  assert.deepEqual(paths({
    "package.json": pkg("@tanstack/react-router"),
    "src/routes/index.tsx": `export const Route = createFileRoute("/")({})`,
    "src/routes/posts.$postId.tsx": `export const Route = createFileRoute('/posts/$postId')({})`,
  }), ["/", "/posts/$postId"]);
});

test("tanstack: an index route and its layout are one page, pathless layouts aren't in the path", { todo: "'/posts' and '/posts/' draft /posts twice; '/_auth/login' drafts /_auth/login" }, () => {
  assert.deepEqual(paths({
    "package.json": pkg("@tanstack/react-router"),
    "src/routes/posts.tsx": `createFileRoute("/posts")`,
    "src/routes/posts.index.tsx": `createFileRoute("/posts/")`,
    "src/routes/_auth.login.tsx": `createFileRoute("/_auth/login")`,
  }), ["/login", "/posts"]);
});

test("monorepo: each app is its own project, named after its folder, and link-only packages are left out", () => {
  const plan = draftPlan(project({
    "package.json": JSON.stringify({ private: true, workspaces: ["apps/*"] }),
    "apps/web/package.json": pkg("next"),
    "apps/web/app/page.tsx": "",
    "apps/admin/package.json": pkg("@sveltejs/kit"),
    "apps/admin/src/routes/users/+page.svelte": "",
    "packages/ui/package.json": pkg("react"),
    "packages/ui/src/Demo.tsx": `<a href="/ui-demo">demo</a>`,
  }));
  assert.deepEqual(plan.map((e) => `${e.project} ${e.path}`).sort(), ["Admin /users", "Web /"]);
});

test("django and flask", () => {
  assert.deepEqual(paths({
    "shop/urls.py": `urlpatterns = [path("", views.home), path("posts/<int:pk>/", views.post), re_path(r"^about/$", views.about), path("blog/", include("blog.urls")), path("static/x", v)]`,
    "app.py": `@app.route("/hello/<name>")\ndef hello(name): ...\n@bp.get("/api/items")\ndef items(): ...`,
    "tests/test_views.py": `@app.route("/from-tests")`,
  }), ["/", "/about", "/hello/:name", "/posts/:pk"]);
});

test("rails and laravel", () => {
  assert.deepEqual(paths({ "config/routes.rb": "Rails.application.routes.draw do\n  root 'home#index'\n  get 'about', to: 'pages#about'\n  resources :posts\nend\n" }),
    ["/", "/about", "/posts", "/posts/:id", "/posts/new"]);
  assert.deepEqual(paths({ "routes/web.php": "<?php\nRoute::get('/', fn () => view('home'));\nRoute::view('/about', 'about');\nRoute::get('/users/{id}', [U::class, 'show']);\nRoute::get('/archive/{year?}', A::class);" }),
    ["/", "/about", "/archive/:year", "/users/:id"]);
});

test("rails: a singular resource has no :id", { todo: "resource :profile drafts /profile/:id" }, () => {
  assert.deepEqual(paths({ "config/routes.rb": "Rails.application.routes.draw do\n  resource :profile\nend\n" }), ["/profile", "/profile/new"]);
});

test("a backend beside a frontend: the server's pages are their own project", () => {
  const plan = draftPlan(project({ "web/package.json": pkg("next"), "web/app/page.tsx": "", "config/routes.rb": "get 'about'\n" }));
  assert.deepEqual(plan.map((e) => `${e.project} ${e.path}`), ["Web /", "Server /about"]);
});

test("any other web app is drafted from its links", () => {
  assert.deepEqual(paths({
    "package.json": pkg("react"),
    "src/Nav.jsx": `<a href="/pricing">P</a><Link to="/docs/intro" /><a href="/api/x" /><img src="/images/a.png" />`,
  }), ["/pricing", "/docs/intro"]);
});

test("dependencies, build output and hidden folders are never read", () => {
  assert.deepEqual(paths({
    "package.json": pkg("next"),
    "app/page.tsx": "",
    "node_modules/x/app/secret/page.tsx": "",
    ".next/server/app/built/page.tsx": "",
    "dist/app/old/page.tsx": "",
  }), ["/"]);
});

test("same name twice gets its path to tell them apart", () => {
  const plan = draftPlan(project({ "package.json": pkg("next"), "app/admin/users/page.tsx": "", "app/admin/settings/users/page.tsx": "" }));
  assert.deepEqual(plan.map((e) => e.name), ["Users", "Users (/admin/settings/users)"]);
});

test("nothing to go on: an empty plan", () => {
  assert.deepEqual(draftPlan(project({ "README.md": "hi" })), []);
});

test("routeOfFile: page files are their route, layouts cover the routes under them", () => {
  assert.deepEqual(routeOfFile("app/page.tsx"), { path: "/", below: false });
  assert.deepEqual(routeOfFile("app/layout.tsx"), { path: "/", below: true });
  assert.deepEqual(routeOfFile("src/app/(shop)/cart/page.tsx"), { path: "/cart", below: false });
  assert.deepEqual(routeOfFile("apps/web/app/@modal/login/page.tsx"), { path: "/login", below: false });
  assert.deepEqual(routeOfFile("app/dashboard/template.jsx"), { path: "/dashboard", below: true });
  assert.deepEqual(routeOfFile("pages/index.tsx"), { path: "/", below: false });
  assert.deepEqual(routeOfFile("pages/blog/index.vue"), { path: "/blog", below: false });
  assert.deepEqual(routeOfFile("pages/blog/[slug].tsx"), { path: "/blog/[slug]", below: false });
  assert.deepEqual(routeOfFile("pages/admin/_layout.vue"), { path: "/admin", below: true });
  assert.deepEqual(routeOfFile("src/routes/+page.svelte"), { path: "/", below: false });
  assert.deepEqual(routeOfFile("src/routes/blog/+layout.svelte"), { path: "/blog", below: true });
  assert.deepEqual(routeOfFile("app\\settings\\page.tsx"), { path: "/settings", below: false });
});

test("routeOfFile: anything that isn't a page or a layout is null", () => {
  for (const f of ["components/Button.tsx", "pages/_app.tsx", "pages/_document.tsx", "pages/api/users.ts", "app/routes/users.$id.tsx", "app/routes/x/page.tsx", "app/globals.css", "src/routes/+page.server.ts"]) {
    assert.equal(routeOfFile(f), null, f);
  }
});

test("shapeOf generalises ids, not words", () => {
  assert.equal(shapeOf("/events/42"), "/events/:id");
  assert.equal(shapeOf("/events/57/"), "/events/:id");
  assert.equal(shapeOf("/u/550e8400-e29b-41d4-a716-446655440000/edit"), "/u/:id/edit");
  assert.equal(shapeOf("/c/5f2b9e1a7c"), "/c/:id");
  assert.equal(shapeOf("/v/dQw4w9WgXcQdQw4w9WgXcQ"), "/v/:id");
  assert.equal(shapeOf("/settings/profile"), "/settings/profile");
  assert.equal(shapeOf("/feed/decade"), "/feed/decade");
  assert.equal(shapeOf("/"), "/");
  assert.equal(shapeOf(""), "/");
});

test("missingLinks: pages linked to that nothing covers, one per shape", () => {
  const screens = [
    { name: "Home", links: [{ to: "/about", text: "About" }, { to: "/events/1", text: "One" }, { to: "/events/2" }, { to: "/blog/hello/" }] },
    { name: "Event", links: [{ to: "/" }, { to: "/team", text: "Team" }, { to: "/api/x" }, { to: "/static/a" }, { to: "/report.pdf" }, { to: "/blog/hello" }] },
    { name: "No links" },
  ];
  assert.deepEqual(missingLinks(screens, ["/", "about", "/blog/[slug]", ""]), [
    { path: "/events/1", from: "Home", text: "One" },
    { path: "/team", from: "Event", text: "Team" },
  ]);
});

test("missingLinks: :id and $id routes cover their pages, and max caps the list", () => {
  const screens = [{ name: "Home", links: [{ to: "/users/7" }, { to: "/posts/7" }, { to: "/a" }, { to: "/b" }, { to: "/c" }] }];
  assert.deepEqual(missingLinks(screens, ["/users/:id", "/posts/$postId"]).map((l) => l.path), ["/a", "/b", "/c"]);
  assert.equal(missingLinks(screens, [], 2).length, 2);
  // a covered route only matches its own segment count
  assert.deepEqual(missingLinks([{ name: "H", links: [{ to: "/users/7/edit" }] }], ["/users/:id"]).map((l) => l.path), ["/users/7/edit"]);
});
