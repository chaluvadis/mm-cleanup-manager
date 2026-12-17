package main

import (
	"github.com/mattermost/mattermost/server/public/plugin"
	"github.com/mattermost/mattermost-plugin-cleanup-manager/server"
)

func main() {
	plugin.ClientMain(server.NewPlugin())
}
