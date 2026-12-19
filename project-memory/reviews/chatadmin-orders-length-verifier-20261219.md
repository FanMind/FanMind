# ChatAdmin orders: verify the snapshot-name length
Date: 2026-12-19. Source review only; the database was not changed.
The controlled Orders SQL declares a maximum of 200 characters. The previous staging comparator validated the column's presence but not this exact check. The narrow catalogue check requires a validated constraint on the intended relation. For the specific missing-limit result, the previous repair is not rerun. Its existing missing-column path now includes the same limit when it creates a missing column.
The [historic staging verification](https://github.com/FanMind/FanMind/actions/runs/49166273598/job/151246451231) is not evidence that the length limit was installed. No Staging/Production permission, schema repair, provider call or authorization is claimed or granted.
