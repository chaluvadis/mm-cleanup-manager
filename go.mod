module github.com/mattermost/mattermost-plugin-cleanup-manager

go 1.27.5

toolchain go1.27.5

require (
	github.com/gorilla/mux v1.8.1
	github.com/mattermost/mattermost/server/public v0.0.0-20261217000000-00000000000000
	github.com/pkg/errors v0.9.1
)

require (
	github.com/davecgh/go-spew v1.1.2-0.20180930191138-d8f796af33cc // indirect
	github.com/pmezard/go-difflib v1.0.0 // indirect
	gopkg.in/yaml.v3 v3.0.1 // indirect
)

# To build, clone Mattermost server source and uncomment the replace directive:
# replace github.com/mattermost/mattermost/server/public => /path/to/mattermost/server/public
