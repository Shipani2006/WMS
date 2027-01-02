# End-to-end tests

Run against the dev servers (client :5174, API :5100). All checks are read-only.

    npm install
    $env:E2E_TOKEN = "<session token of a signed-in user>"   # signed-in tests; without it they are skipped
    npm run test:playwright
    npm run test:selenium                                      # SE_BROWSER=MicrosoftEdge for Edge

Never commit the token.
