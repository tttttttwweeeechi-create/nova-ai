export function normalizeAdminEmail(value) {
  return String(value || "").trim().toLowerCase();
}

export function isValidAdminEmail(value) {
  const email = normalizeAdminEmail(value);
  return email.length <= 254 && /^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(email);
}

export function isOwnerAdmin(user, configuredOwnerEmail) {
  const ownerEmail = normalizeAdminEmail(configuredOwnerEmail);
  return Boolean(
    ownerEmail &&
    normalizeAdminEmail(user?.email) === ownerEmail &&
    user?.adminRole === "owner"
  );
}

export function canManageAdminList(user, configuredOwnerEmail) {
  return isOwnerAdmin(user, configuredOwnerEmail);
}

export function canRemoveAdmin(targetEmail, configuredOwnerEmail) {
  const target = normalizeAdminEmail(targetEmail);
  const owner = normalizeAdminEmail(configuredOwnerEmail);
  return Boolean(target && owner && target !== owner);
}

export function isAdminAccount(role) {
  return role === "admin" || role === "owner";
}
