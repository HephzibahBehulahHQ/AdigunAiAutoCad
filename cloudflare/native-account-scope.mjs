// Product-local adapter to the actual native CAD lifecycle, never a second drawing model.
const wrappers = new WeakMap(),
  proven = new WeakSet(),
  pending = new Map();
const api = () => {
  const value = window.AdigunCADWorkspace;
  if (!value) throw new Error("Native CAD workspace is unavailable");
  return value;
};
export function currentOwnerScope() {
  const identity = api().identity();
  if (!wrappers.has(identity))
    wrappers.set(
      identity,
      Object.freeze({
        userId: identity.userId,
        instance: identity.instance,
        get active() {
          return api().identity() === identity;
        },
      }),
    );
  return wrappers.get(identity);
}
export function selectVerifiedOwner(userId, force = false, nonce = null) {
  api().switchOwner(userId, nonce, force);
  return currentOwnerScope();
}
export function captureGuestTransfer() {
  const owner = currentOwnerScope();
  if (owner.userId || !owner.active) return null;
  const text = api().capture();
  if (!text) return null;
  const parsed = window.AdigunCADEngine.parseProject(text);
  if (!parsed.valid) return null;
  const item = Object.freeze({
    token: crypto.randomUUID(),
    sourceInstance: owner.instance,
    document: parsed.project,
  });
  proven.add(item);
  return item;
}
export function bindGuestTransfer(transfer, userId) {
  const owner = currentOwnerScope();
  if (!proven.has(transfer) || !owner.active || owner.userId !== userId)
    return false;
  pending.set(userId, [...(pending.get(userId) || []), transfer]);
  proven.delete(transfer);
  return true;
}
export function pendingGuestTransfer(owner) {
  return owner.active && owner.userId
    ? pending.get(owner.userId)?.[0] || null
    : null;
}
export function consumeGuestTransfer(owner, token) {
  if (!owner.active || !owner.userId) return false;
  const rows = pending.get(owner.userId) || [];
  if (!rows.some((row) => row.token === token)) return false;
  pending.set(
    owner.userId,
    rows.filter((row) => row.token !== token),
  );
  return true;
}
