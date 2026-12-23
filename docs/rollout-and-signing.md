# Rollout and signing

How a tested update reaches servers. **Nothing on this page exists yet.** It arrives in step 3 of acasa's build order.

- The catalogue is signed and published, several times a week, without an acasa release.
- An update reaches 5% of servers, then 25%, then all. Each server decides its place from a hash of its own random ID, so no tracking is needed.
- A version can be marked bad, which stops further installs.
- A security fix goes to all servers at once.
- **The catalogue has its own signing key,** separate from the key of acasa releases. Agents never touch either.

What a server does with an update, including the rollback, is described in the `acasa` repository.
