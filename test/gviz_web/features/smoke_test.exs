defmodule GVizWeb.Features.SmokeTest do
  use PhoenixTest.Playwright.Case, async: true

  import ExUnit.CaptureLog

  test "homepage loads in a real browser without JS errors", %{conn: conn} do
    log =
      capture_log([level: :error], fn ->
        conn
        |> visit("/")
        |> assert_has("h1", text: "Welcome to DepViz!")
        |> assert_has("input[type='file']#file-selector")
      end)

    assert log == "", "browser reported errors:\n#{log}"
  end
end
