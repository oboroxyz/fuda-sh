module capacity {
  // One attempt per ID. A retry that issues a new Right gets a fresh ID.
  type Phase = Fresh | Pending | Held | Active | Consumed | Failed | Revoked
  pure val ids = Set(0, 1, 2)
  pure val limit = 2

  var phase: int -> Phase
  var reserved: int

  action init = all {
    phase' = ids.mapBy(_ => Fresh),
    reserved' = 0,
  }

  action move(id: int, target: Phase, change: int): bool = all {
    phase' = phase.set(id, target),
    reserved' = reserved + change,
  }

  // Each counter change is one guarded D1 statement or batch.
  action transition(id: int, doubleRelease: bool): bool = any {
    all { phase.get(id) == Fresh, reserved < limit, move(id, Pending, 1) },
    all { phase.get(id) == Pending, move(id, Failed, -1) },
    all { phase.get(id) == Pending, move(id, Held, 0) },
    all { phase.get(id) == Pending, move(id, Active, 0) },
    all { phase.get(id) == Active, move(id, Consumed, 0) },
    all { phase.get(id).in(Set(Active, Consumed)), move(id, Revoked, -1) },
    all {
      phase.get(id) == Revoked,
      move(id, Revoked, if (doubleRelease and reserved > 0) -1 else 0),
    },
  }

  action step = {
    nondet id = ids.oneOf()
    transition(id, false)
  }

  action unguardedRetry = {
    nondet id = ids.oneOf()
    transition(id, true)
  }

  val accounting = and {
    reserved <= limit,
    reserved == ids.filter(id => phase.get(id).in(Set(Pending, Held, Active, Consumed))).size(),
  }
}
