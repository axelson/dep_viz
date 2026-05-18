defmodule GVizWeb.GraphControllerTest do
  use GVizWeb.ConnCase

  test "GET / renders the force layout page", %{conn: conn} do
    conn = get(conn, "/")
    assert html_response(conn, 200) =~ "Welcome to DepViz!"
  end

  test "GET / includes file upload input", %{conn: conn} do
    conn = get(conn, "/")
    assert html_response(conn, 200) =~ "file-selector"
  end

  test "GET /sample_dot_file_list returns JSON list of dot files", %{conn: conn} do
    conn = get(conn, "/sample_dot_file_list")
    files = json_response(conn, 200)
    assert is_list(files)
    assert Enum.all?(files, &String.ends_with?(&1, ".dot"))
  end
end
