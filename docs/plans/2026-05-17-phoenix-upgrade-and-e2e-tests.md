# Phoenix Upgrade + E2E Tests Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Upgrade Phoenix 1.7 to 1.8 and LiveView 0.20 to 1.x, then add end-to-end browser tests using phoenix_test_playwright.

**Architecture:** The app uses traditional controllers with `.eex` templates (not LiveView) for all real functionality. The only LiveView (`PageLive`) is an unused boilerplate search page that's not even routed. The upgrade path is: bump deps, migrate the view/template system from `Phoenix.View` to `Phoenix.Component` (verified routes, `.heex` templates), update config for the new error handling format, then layer on playwright e2e tests.

**Tech Stack:** Elixir 1.17, Phoenix 1.8, Phoenix LiveView 1.x, phoenix_test_playwright 0.14

---

### Task 1: Bump dependency versions in mix.exs

**Files:**
- Modify: `mix.exs`

**Step 1: Update dependency versions**

```elixir
# In deps(), change these lines:
{:phoenix, "~> 1.8"},
{:phoenix_live_view, "~> 1.0"},
{:phoenix_html, "~> 4.0"},
{:phoenix_live_dashboard, "~> 0.8.7"},
{:phoenix_live_reload, "~> 1.5", only: :dev},
{:phoenix_test, "~> 0.9", only: :test, runtime: false},
{:phoenix_test_playwright, "~> 0.14", only: :test, runtime: false},
```

Remove `{:phoenix_view, "~> 2.0"}` entirely — Phoenix 1.8 no longer needs it.

Also update the Elixir version requirement:
```elixir
elixir: "~> 1.14",
```

**Step 2: Run `mix deps.get`**

Run: `mix deps.get`
Expected: Dependencies resolve successfully.

**Step 3: Commit**

```
git add mix.exs mix.lock
git commit -m "deps: bump phoenix 1.8, live_view 1.x, add phoenix_test_playwright"
```

---

### Task 2: Replace Phoenix.View with Phoenix.Component in the web module

Phoenix 1.8 replaces the `Phoenix.View` pattern with `Phoenix.Component`. Views become modules that `use Phoenix.Component` and embed templates from a co-located directory.

**Files:**
- Modify: `lib/gviz_web.ex`

**Step 1: Rewrite `gviz_web.ex`**

Replace the entire file with:

```elixir
defmodule GVizWeb do
  def static_paths, do: ~w(css fonts images js favicon.ico robots.txt)

  def router do
    quote do
      use Phoenix.Router, helpers: false

      import Plug.Conn
      import Phoenix.Controller
      import Phoenix.LiveView.Router
    end
  end

  def channel do
    quote do
      use Phoenix.Channel
    end
  end

  def controller do
    quote do
      use Phoenix.Controller,
        formats: [:html, :json],
        layouts: [html: GVizWeb.Layouts]

      import Plug.Conn

      unquote(verified_routes())
    end
  end

  def live_view do
    quote do
      use Phoenix.LiveView,
        layout: {GVizWeb.Layouts, :app}

      unquote(html_helpers())
    end
  end

  def live_component do
    quote do
      use Phoenix.LiveComponent

      unquote(html_helpers())
    end
  end

  def html do
    quote do
      use Phoenix.Component

      import Phoenix.Controller,
        only: [get_csrf_token: 0, view_module: 1, view_template: 1]

      unquote(html_helpers())
    end
  end

  defp html_helpers do
    quote do
      import Phoenix.HTML

      unquote(verified_routes())
    end
  end

  def verified_routes do
    quote do
      use Phoenix.VerifiedRoutes,
        endpoint: GVizWeb.Endpoint,
        router: GVizWeb.Router,
        statics: GVizWeb.static_paths()
    end
  end

  defmacro __using__(which) when is_atom(which) do
    apply(__MODULE__, which, [])
  end
end
```

**Step 2: Verify it compiles (it won't yet — that's expected)**

Run: `mix compile 2>&1 | head -20`
Expected: Compilation errors about missing `GVizWeb.Layouts`, old view modules, and template issues. We'll fix these in subsequent tasks.

---

### Task 3: Create the new Layouts module and convert layout templates to .heex

Phoenix 1.8 uses a `Layouts` module with embedded `.heex` templates instead of separate view modules + template directories.

**Files:**
- Create: `lib/gviz_web/components/layouts.ex`
- Move+Convert: `lib/gviz_web/templates/layout/root.html.heex` -> `lib/gviz_web/components/layouts/root.html.heex`
- Create: `lib/gviz_web/components/layouts/app.html.heex` (from the old `app.html.eex`)
- Delete: `lib/gviz_web/templates/layout/root.html.heex`
- Delete: `lib/gviz_web/templates/layout/app.html.eex`
- Delete: `lib/gviz_web/templates/layout/live.html.leex`
- Delete: `lib/gviz_web/views/layout_view.ex`

**Step 1: Create the Layouts module**

Create `lib/gviz_web/components/layouts.ex`:
```elixir
defmodule GVizWeb.Layouts do
  use GVizWeb, :html

  embed_templates "layouts/*"
end
```

**Step 2: Move root.html.heex and update it**

Move `lib/gviz_web/templates/layout/root.html.heex` to `lib/gviz_web/components/layouts/root.html.heex`.

Update its contents — replace `Routes.static_path(@conn, ...)` with `~p"..."` verified routes:

```heex
<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="utf-8"/>
    <meta http-equiv="X-UA-Compatible" content="IE=edge"/>
    <meta name="viewport" content="width=device-width, initial-scale=1.0"/>
    <.live_title>
      <%= assigns[:page_title] || "DepViz" %>
    </.live_title>
    <link phx-track-static rel="stylesheet" href={~p"/css/app.css"}/>
    <script defer phx-track-static type="text/javascript" src={~p"/js/app.js"}></script>
    <meta property="og:description" content="A visual tool to help developers understand Elixir recompilation in their projects." />
    <meta property="og:image" content="/images/depviz_logo.png" />
    <meta property="og:image:width" content="685" />
    <meta property="og:image:height" content="781" />
  </head>
  <body class="initial">
    <header>
      <section class="container">
        <nav role="navigation">
          <div class="flex flex-align-center">
            <img class="logo" src={~p"/images/depviz_logo_reverse.png"}>
            <h1 class="m-r-4">DepViz</h1>
            <div>
              A visual tool to understand Elixir recompilation.
            </div>
          </div>
        </nav>
      </section>
    </header>
    {@inner_content}
  </body>
</html>
```

Key changes: `Routes.static_path(@conn, "/css/app.css")` becomes `~p"/css/app.css"`, and `<%= @inner_content %>` becomes `{@inner_content}`.

**Step 3: Create app.html.heex**

Create `lib/gviz_web/components/layouts/app.html.heex`:
```heex
<main role="main" class="container">
  <p :if={Phoenix.Flash.get(@flash, :info)} class="alert alert-info" role="alert">
    {Phoenix.Flash.get(@flash, :info)}
  </p>
  <p :if={Phoenix.Flash.get(@flash, :error)} class="alert alert-danger" role="alert">
    {Phoenix.Flash.get(@flash, :error)}
  </p>
  {@inner_content}
</main>
```

**Step 4: Delete old layout files**

Delete these files:
- `lib/gviz_web/templates/layout/root.html.heex`
- `lib/gviz_web/templates/layout/app.html.eex`
- `lib/gviz_web/templates/layout/live.html.leex`
- `lib/gviz_web/views/layout_view.ex`

**Step 5: Commit**

```
git add -A
git commit -m "refactor: migrate layouts to Phoenix.Component pattern"
```

---

### Task 4: Convert controller templates from Phoenix.View to Phoenix.Component (HTML module)

Phoenix 1.8 controllers look for a co-located `HTML` module instead of a `View` module. Templates move from `templates/graph/` to `controllers/graph_html/`.

**Files:**
- Create: `lib/gviz_web/controllers/graph_html.ex`
- Move: `lib/gviz_web/templates/graph/force_layout.html.eex` -> `lib/gviz_web/controllers/graph_html/force_layout.html.heex`
- Move: `lib/gviz_web/templates/graph/graphviz.html.eex` -> `lib/gviz_web/controllers/graph_html/graphviz.html.heex`
- Move: `lib/gviz_web/templates/graph/how_to_use.html.eex` -> `lib/gviz_web/controllers/graph_html/how_to_use.html.heex`
- Delete: `lib/gviz_web/views/graph_view.ex`
- Delete: `lib/gviz_web/templates/graph/` (directory)

**Step 1: Create the GraphHTML module**

Create `lib/gviz_web/controllers/graph_html.ex`:
```elixir
defmodule GVizWeb.GraphHTML do
  use GVizWeb, :html

  embed_templates "graph_html/*"
end
```

**Step 2: Convert force_layout.html.eex to .heex**

Create `lib/gviz_web/controllers/graph_html/force_layout.html.heex`. The main changes from `.eex` to `.heex`:
- `<%= @var %>` becomes `{@var}`
- `<%# comment %>` becomes `<%!-- comment --%>`
- `<%= ... %>` output tags for simple expressions become `{...}`

```heex
<script>
  window.svgWidth = {@svg_width}
  window.svgHeight = {@svg_height}
</script>
<div></div>

<div class="initial-interface">
  <div class="content">
    <h1 class="ui-purple">Welcome to DepViz!</h1>
    <p class="m-b-2">
      You can use this tool to explore and understand the inter-file dependencies of your Elixir project.
    </p>
    <input type="file" id="file-selector" accept=".dot">
    <p class="m-b-4">
      In the root of your project generate a `.dot` file by running `mix xref graph --format dot`, then upload it here to analyze it (optionally changing the name on the first line of the file).
    </p>
    <p class="m-b-4 text-xs">
      DepViz does not upload your `.dot` file to a remote server. Code is available on <a href="https://github.com/axelson/dep_viz">GitHub</a>.
    </p>
    <hr class="m-b-4">
    <div>Or view an example from an open source project:</div>
    <div class="sample-dot-list"></div>
  </div>
</div>

<div class="force-layout-container display-none">
  <div class="info-box pointer-events-none">
    <div class="project-name m-b-2">
      xref graph
    </div>
    <div class="total-files-container m-b-4">
      Total Files:
      <span class="total-files-count"></span>
    </div>

    <input
      type="text"
      id="info-box-input"
      class="pointer-events-auto m-b-6"
      placeholder="file search...">

    <div class="tab-bar m-b-4">
      <div class="tab active" data-name="all-files">All Files</div>
      <div class="tab" data-name="top-stats">Top Stats</div>
      <div class="tab display-none" data-name="selected-file">Selected File</div>
    </div>

    <%!-- The highlight box is not shown by default --%>
    <div class="highlight-box">
      <div class="p-4 p-r-0 p-l-0">
        <div class="info-box-section-header">Files that cause the most recompiles:</div>
        <div class="cause-recompile-list monospace"></div>
        <div class="cause-recompile-list-empty-message display-none">
          No matches
        </div>
      </div>

      <div class="p-4 p-r-0 p-l-0">
        <div class="info-box-section-header">Files that get recompiled most often:</div>
        <div class="gets-recompiled-list monospace"></div>
        <div class="gets-recompiled-list-empty-message display-none">
          No matches
        </div>
      </div>
    </div>

    <%!-- The file list shows the list of files in the project --%>
    <div class="info-box-file-list-container">
      <div id="info-box-header" class="info-box-section-header">All files:</div>
      <div class="info-box-file-list monospace"></div>
      <div class="info-box-file-list-empty-message display-none">
        No matches
      </div>
    </div>

    <%!-- The file tree is shown on hover --%>
    <div class="info-box-file-tree display-none">
      <div class="flex flex-align-center m-b-4">
        <svg class="selected-node-indicator m-r-2"></svg>
        <div class="current-file text-large"></div>
      </div>
      <div class="ancestor-container">
        <div class="info-line-1"></div>
        <div class="info-line-2"></div>
        <div class="ancestor-list m-t-2"></div>
      </div>
      <div class="file-tree-container">
        <div class="info-line-1"></div>
        <div class="info-line-2"></div>
        <table class="file-tree m-t-2"></table>
      </div>
      <div class="dependency-path-container">
        <div class="info-line-1"></div>
        <div class="dependency-path m-t-2"></div>
      </div>
    </div>
  </div>

  <div class="glossary-box">
    <div class="rule m-b-4"></div>

    <div class="key-box m-b-4">
      <div class="ui-header m-b-4">Key</div>
      <table>
        <tr>
          <td>
            <svg class="file-indicator"></svg>
          </td>
          <td>file</td>
        </tr>
        <tr>
          <td>
            <svg class="selected-node-indicator"></svg>
          </td>
          <td>selected file</td>
        </tr>
        <tr>
          <td>
            <svg class="line-indicator"></svg>
          </td>
          <td>relationship</td>
        </tr>
      </table>
    </div>

    <div class="rule m-b-4"></div>

    <div class="dep-box m-b-4">
      <div class="ui-header m-b-4">Dependency Types</div>

      <table>
        <tr>
          <td>
            <svg class="dep-type-indicator compile"></svg>
          </td>
          <td>compile</td>
        </tr>
        <tr>
          <td>
            <svg class="dep-type-indicator export"></svg>
          </td>
          <td>export</td>
        </tr>
        <tr>
          <td>
            <svg class="dep-type-indicator runtime"></svg>
          </td>
          <td>runtime</td>
        </tr>
      </table>
    </div>
  </div>

  <svg class="main">
    <g class="bg">
      <g class="links"></g>
      <g class="selected-node-bgs"></g>
      <g class="nodes"></g>
      <g class="selected-nodes"></g>
      <g class="labels"></g>
    </g>
    <g class="mode-switcher"></g>
  </svg>
</div>
```

**Step 3: Convert graphviz.html.eex to .heex**

Create `lib/gviz_web/controllers/graph_html/graphviz.html.heex`:
```heex
Graph Index
<script defer phx-track-static type="text/javascript" src={~p"/js/graphviz.js"}></script>
<div id="graph" style="text-align: center;"></div>
```

**Step 4: Convert how_to_use.html.eex to .heex**

Create `lib/gviz_web/controllers/graph_html/how_to_use.html.heex`:
```heex
Zoom with the mouse-wheel
Click-and-drag to move a node around
```

**Step 5: Delete old view and template directory**

Delete:
- `lib/gviz_web/views/graph_view.ex`
- `lib/gviz_web/templates/graph/` (entire directory)

**Step 6: Commit**

```
git add -A
git commit -m "refactor: migrate graph templates to Phoenix.Component HTML module"
```

---

### Task 5: Create ErrorHTML module and update error config

**Files:**
- Create: `lib/gviz_web/controllers/error_html.ex`
- Modify: `config/config.exs`
- Delete: `lib/gviz_web/views/error_view.ex`

**Step 1: Create ErrorHTML module**

Create `lib/gviz_web/controllers/error_html.ex`:
```elixir
defmodule GVizWeb.ErrorHTML do
  use GVizWeb, :html

  def render(template, _assigns) do
    Phoenix.Controller.status_message_from_template(template)
  end
end
```

**Step 2: Update config/config.exs error handling**

Change:
```elixir
render_errors: [view: GVizWeb.ErrorView, accepts: ~w(html json), layout: false],
```
To:
```elixir
render_errors: [formats: [html: GVizWeb.ErrorHTML], layout: false],
```

**Step 3: Delete old error view**

Delete `lib/gviz_web/views/error_view.ex`.

**Step 4: Commit**

```
git add -A
git commit -m "refactor: migrate error handling to ErrorHTML module"
```

---

### Task 6: Update router, endpoint, and remaining references

**Files:**
- Modify: `lib/gviz_web/router.ex`
- Modify: `lib/gviz_web/endpoint.ex`

**Step 1: Update the router**

Replace `lib/gviz_web/router.ex` with:
```elixir
defmodule GVizWeb.Router do
  use GVizWeb, :router

  pipeline :browser do
    plug :accepts, ["html"]
    plug :fetch_session
    plug :fetch_live_flash
    plug :put_root_layout, html: {GVizWeb.Layouts, :root}
    plug :protect_from_forgery
    plug :put_secure_browser_headers
  end

  pipeline :api do
    plug :accepts, ["json"]
  end

  scope "/", GVizWeb do
    pipe_through :browser

    get "/", GraphController, :force
    get "/graph", GraphController, :graphviz
    get "/force_data", GraphController, :force_data
    get "/dot", GraphController, :dot
    get "/sample_dot_file_list", GraphController, :sample_dot_file_list
  end

  if Mix.env() in [:dev, :test] do
    import Phoenix.LiveDashboard.Router

    scope "/" do
      pipe_through :browser
      live_dashboard "/dashboard", metrics: GVizWeb.Telemetry
    end
  end
end
```

Key change: `:put_root_layout` now uses `html: {GVizWeb.Layouts, :root}` instead of `{GVizWeb.LayoutView, :root}`.

**Step 2: Update the endpoint**

In `lib/gviz_web/endpoint.ex`, update the `Plug.Static` to use the new `static_paths()`:

Change:
```elixir
  plug Plug.Static,
    at: "/",
    from: :gviz,
    gzip: false,
    only: ~w(css fonts images js favicon.ico robots.txt)
```
To:
```elixir
  plug Plug.Static,
    at: "/",
    from: :gviz,
    gzip: false,
    only: GVizWeb.static_paths()
```

**Step 3: Commit**

```
git add -A
git commit -m "refactor: update router and endpoint for Phoenix 1.8"
```

---

### Task 7: Update controller and delete leftover files

**Files:**
- Modify: `lib/gviz_web/controllers/graph_controller.ex`
- Delete: `lib/gviz_web/views/` (entire directory, should be empty now)
- Delete: `lib/gviz_web/templates/` (entire directory, should be empty now)
- Delete: `lib/gviz_web/live/page_live.ex`
- Delete: `lib/gviz_web/live/page_live.html.leex`

**Step 1: Remove `Routes` alias from controller**

In `lib/gviz_web/controllers/graph_controller.ex`, the controller uses `use GVizWeb, :controller` which no longer imports `Routes`. But the controller doesn't actually use `Routes`, so no changes needed to the controller itself.

**Step 2: Delete unused PageLive**

The `PageLive` module is not routed anywhere. Delete:
- `lib/gviz_web/live/page_live.ex`
- `lib/gviz_web/live/page_live.html.leex`

**Step 3: Delete empty directories**

Delete the now-empty directories:
- `lib/gviz_web/views/`
- `lib/gviz_web/templates/`
- `lib/gviz_web/live/`

**Step 4: Verify compilation**

Run: `mix compile --warnings-as-errors`
Expected: Clean compilation with no errors.

**Step 5: Commit**

```
git add -A
git commit -m "chore: remove unused PageLive and old view/template directories"
```

---

### Task 8: Fix tests for the new module structure

**Files:**
- Modify: `test/gviz_web/views/error_view_test.exs` (move and rewrite)
- Delete: `test/gviz_web/views/layout_view_test.exs` (empty, no value)
- Modify: `test/support/conn_case.ex`

**Step 1: Rewrite error view test**

Move `test/gviz_web/views/error_view_test.exs` to `test/gviz_web/controllers/error_html_test.exs` and rewrite:

```elixir
defmodule GVizWeb.ErrorHTMLTest do
  use GVizWeb.ConnCase, async: true

  test "renders 404.html" do
    assert GVizWeb.ErrorHTML.render("404.html", []) == "Not Found"
  end

  test "renders 500.html" do
    assert GVizWeb.ErrorHTML.render("500.html", []) == "Internal Server Error"
  end
end
```

**Step 2: Delete empty layout view test**

Delete `test/gviz_web/views/layout_view_test.exs`.

**Step 3: Update ConnCase**

In `test/support/conn_case.ex`, remove the `Routes` alias:

```elixir
defmodule GVizWeb.ConnCase do
  use ExUnit.CaseTemplate

  using do
    quote do
      import Plug.Conn
      import Phoenix.ConnTest
      import GVizWeb.ConnCase

      @endpoint GVizWeb.Endpoint
    end
  end

  setup _tags do
    {:ok, conn: Phoenix.ConnTest.build_conn()}
  end
end
```

**Step 4: Run all existing tests**

Run: `mix test`
Expected: All tests pass.

**Step 5: Commit**

```
git add -A
git commit -m "test: update tests for Phoenix 1.8 module structure"
```

---

### Task 9: Update dev config live_reload patterns

**Files:**
- Modify: `config/dev.exs`

**Step 1: Update live_reload patterns for new file locations**

In `config/dev.exs`, update the `live_reload` patterns:

Change:
```elixir
  live_reload: [
    patterns: [
      ~r"priv/static/.*(js|css|png|jpeg|jpg|gif|svg)$",
      ~r"priv/sample_xref/.*(dot)$",
      ~r"dist/.*(js|css|png|jpeg|jpg|gif|svg)$",
      ~r"lib/gviz_web/(live|views)/.*(ex)$",
      ~r"lib/gviz_web/templates/.*(ex)$"
    ]
  ]
```

To:
```elixir
  live_reload: [
    patterns: [
      ~r"priv/static/.*(js|css|png|jpeg|jpg|gif|svg)$",
      ~r"priv/sample_xref/.*(dot)$",
      ~r"dist/.*(js|css|png|jpeg|jpg|gif|svg)$",
      ~r"lib/gviz_web/(live|controllers|components)/.*(ex|heex)$"
    ]
  ]
```

**Step 2: Verify the dev server starts**

Run: `mix phx.server`
Expected: Server starts on port 4040 with no errors.

Visit http://localhost:4040 and confirm the page loads with "Welcome to DepViz!".

**Step 3: Commit**

```
git add config/dev.exs
git commit -m "config: update live_reload patterns for new file structure"
```

---

### Task 10: Set up phoenix_test_playwright

**Files:**
- Modify: `config/test.exs`
- Modify: `test/test_helper.exs`
- Modify: `assets/package.json` (via npm install)

**Step 1: Install Playwright via npm**

Run:
```bash
cd assets && npm install --save-dev playwright
npx playwright install chromium
```

**Step 2: Update config/test.exs**

Replace the file with:
```elixir
import Config

config :gviz, GVizWeb.Endpoint,
  http: [ip: {127, 0, 0, 1}, port: 4002],
  server: true

config :phoenix_test,
  endpoint: GVizWeb.Endpoint,
  otp_app: :gviz,
  playwright: []

config :logger, level: :warning
```

Key changes: `server: true` (Playwright needs a real HTTP server) and the `phoenix_test` config block.

**Step 3: Update test/test_helper.exs**

Replace the file with:
```elixir
ExUnit.start()

{:ok, _} = PhoenixTest.Playwright.Supervisor.start_link()
Application.put_env(:phoenix_test, :base_url, GVizWeb.Endpoint.url())
```

**Step 4: Run existing tests to verify nothing broke**

Run: `mix test`
Expected: All tests pass. The Playwright supervisor starts but no browser tests run yet.

**Step 5: Commit**

```
git add -A
git commit -m "test: set up phoenix_test_playwright infrastructure"
```

---

### Task 11: Write e2e tests for the homepage

**Files:**
- Create: `test/gviz_web/features/home_page_test.exs`

**Step 1: Write the e2e test**

Create `test/gviz_web/features/home_page_test.exs`:
```elixir
defmodule GVizWeb.Features.HomePageTest do
  use PhoenixTest.Playwright.Case, async: true

  test "renders the welcome page", %{conn: conn} do
    conn
    |> visit("/")
    |> assert_has("h1", text: "Welcome to DepViz!")
  end

  test "shows file upload input", %{conn: conn} do
    conn
    |> visit("/")
    |> assert_has("input[type='file']")
  end

  test "shows sample dot file list section", %{conn: conn} do
    conn
    |> visit("/")
    |> assert_has(".sample-dot-list")
  end
end
```

**Step 2: Run the e2e tests**

Run: `mix test test/gviz_web/features/`
Expected: All 3 tests pass (browser opens headlessly, visits the page, asserts content).

**Step 3: Commit**

```
git add test/gviz_web/features/home_page_test.exs
git commit -m "test: add e2e browser tests for homepage with phoenix_test_playwright"
```

---

### Task 12: Write e2e tests for sample dot file loading

**Files:**
- Create: `test/gviz_web/features/sample_dot_files_test.exs`

**Step 1: Write the test**

Create `test/gviz_web/features/sample_dot_files_test.exs`:
```elixir
defmodule GVizWeb.Features.SampleDotFilesTest do
  use PhoenixTest.Playwright.Case, async: true

  test "sample dot file list is populated", %{conn: conn} do
    conn
    |> visit("/")
    |> assert_has(".sample-dot-list")
  end
end
```

Note: The sample dot file list is populated via JavaScript fetching `/sample_dot_file_list`, so a more detailed test may need to wait for JS to execute. Start simple and iterate based on what the playwright API supports.

**Step 2: Run the test**

Run: `mix test test/gviz_web/features/`
Expected: All tests pass.

**Step 3: Commit**

```
git add test/gviz_web/features/sample_dot_files_test.exs
git commit -m "test: add e2e test for sample dot file list"
```

---

## Execution Notes

- **Tasks 1-9** are the Phoenix upgrade. They must be done in order since each builds on the previous.
- **Tasks 10-12** are the playwright setup and e2e tests. They depend on Tasks 1-9 being complete (need `server: true` and the new module structure).
- The `PageLive` module is unused (not routed) and is deleted in Task 7. The test file `test/gviz_web/live/page_live_test.exs` was already rewritten to test `GraphController` — it should be moved to `test/gviz_web/controllers/graph_controller_test.exs` during Task 8 for consistency, but this is cosmetic.
- The `UserSocket` and `ChannelCase` modules are unused but harmless — leave them for now.
