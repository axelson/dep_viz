import Config

config :gviz, GVizWeb.Endpoint,
  http: [ip: {127, 0, 0, 1}, port: 4002],
  server: true

config :phoenix_test,
  endpoint: GVizWeb.Endpoint,
  otp_app: :gviz,
  playwright: []

config :logger, level: :warning
