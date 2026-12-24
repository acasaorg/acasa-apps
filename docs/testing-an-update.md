# Testing an update

Built for people who are not programmers. **Nothing on this page exists yet.** It arrives in step 3 of acasa's build order.

1. Renovate or a contributor opens a pull request with the new version and digest.
2. A virtual machine on our own computer starts the *old* version, loads sample data, upgrades, and runs the app's check. It does this on Debian and Ubuntu, on amd64 and arm64.
3. A tester runs one command on a real server. It installs that exact version, checks it and prints a report. The tester adds what they tested and pastes it into the pull request.
4. A green result and one report from someone other than the author let the update into the [slow rollout](rollout-and-signing.md).

Until there are testers, the owner is the tester. That limits the number of apps.

**A security fix** skips the human tester and the slow rollout. It ships after the automated tests, and rollback protects the user.

Regular testers get credited in the app's page, and later the right to approve their own apps. That is how the project stops depending on one person.
