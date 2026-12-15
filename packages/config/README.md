# @game/config

`app.json` holds the app's display name, Worker name and hostname. Change the name here and nowhere else.

After editing it, run `npm run configure` at the repository root to regenerate the server's Wrangler file. The server's `dev`, `test` and `deploy` scripts do this for you.

Note that changing `workerName` after the first deploy creates a separate Worker, and matches stored by the old one are not carried over.
