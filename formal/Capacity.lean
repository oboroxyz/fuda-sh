import Std

namespace Capacity

inductive Phase where
  | fresh | pending | held | active | consumed | failed | revoked

open Phase

def occupied : Phase → Nat
  | pending | held | active | consumed => 1
  | fresh | failed | revoked => 0

def places : List Phase → Nat
  | [] => 0
  | a :: rest => occupied a + places rest

theorem placesAppend (left right : List Phase) :
    places (left ++ right) = places left + places right := by
  induction left with
  | nil => simp [places]
  | cons a rest ih => simp [places, ih, Nat.add_assoc]

theorem freshPlaces (count : Nat) : places (List.replicate count fresh) = 0 := by
  induction count with
  | zero => rfl
  | succ n ih => simp [List.replicate_succ, places, occupied, ih]

-- The counter is stored separately from the rights. An unknown outcome or an
-- orphaned attestation stays held until an operator reconciles it.
inductive Change (capacity n : Nat) : Phase → Phase → Nat → Prop where
  | reserve (room : n < capacity) : Change capacity n fresh pending (n + 1)
  | fail : Change capacity n pending failed (n - 1)
  | uncertain : Change capacity n pending held n
  | issue : Change capacity n pending active n
  | consume : Change capacity n active consumed n
  | revoke : Change capacity n active revoked (n - 1)
  | revokeConsumed : Change capacity n consumed revoked (n - 1)
  | retry : Change capacity n revoked revoked n

-- A step selects one attempt at an arbitrary position. The other attempts
-- retain their identity, even when several have the same phase.
inductive Reachable (capacity : Nat) : List Phase → Nat → Prop where
  | start (count : Nat) : Reachable capacity (List.replicate count fresh) 0
  | step {left right : List Phase} {a b : Phase} {n m : Nat}
      (prior : Reachable capacity (left ++ a :: right) n)
      (change : Change capacity n a b m) :
      Reachable capacity (left ++ b :: right) m

theorem accounting {capacity n : Nat} {attempts : List Phase}
    (h : Reachable capacity attempts n) :
    n = places attempts ∧ n ≤ capacity := by
  induction h with
  | start count =>
    simp [freshPlaces]
  | step prior change ih =>
    cases change <;> simp [placesAppend, places, occupied] at ih ⊢ <;> omega

theorem retryPreservesCounter {capacity n m : Nat} {target : Phase}
    (h : Change capacity n revoked target m) : m = n := by
  cases h
  rfl

end Capacity
