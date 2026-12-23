# Review policy

| Change | What it needs |
| --- | --- |
| A new version of an app | Green checks, and one test report from someone other than the author |
| A security fix | Green checks. No human tester |
| A new app | The owner |
| Extra privileges: privileged mode, host networking or the Docker socket | The other AI tool and the owner, and a visible warning for the user |
| A changed image, such as another publisher | The owner |
| The checks, the schema or the list of allowed options | The owner reads every line |

Extra privileges were planned to need two human reviewers. acasa has one maintainer, and its rules must never wait for a second person. When a second maintainer joins, that person takes the place of the AI tool.

Until the upgrade tests and the tester command exist, the owner decides on every change. GitHub can't enforce this table while the repository is private on the free plan.
