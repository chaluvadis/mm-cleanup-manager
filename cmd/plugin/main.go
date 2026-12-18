package main

import (
	"github.com/mattermost/mattermost-plugin-cleanup-manager/server/mmapi"
	"github.com/mattermost/mattermost-plugin-cleanup-manager/server"
)

func main() {
	mmapi.ClientMain(server.NewPlugin())
}
