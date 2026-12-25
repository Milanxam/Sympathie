const GUEST_KEY = "sympathie.ratingPromptShown";

export function guestRatingPromptShown() {
  try {
    return localStorage.getItem(GUEST_KEY) === "1";
  } catch {
    return false;
  }
}

export function markGuestRatingPromptShown() {
  try {
    localStorage.setItem(GUEST_KEY, "1");
  } catch {
    /* ignore */
  }
}

export function hasAuthToken() {
  try {
    return Boolean(localStorage.getItem("sympathie.auth"));
  } catch {
    return false;
  }
}

// Automatic prompt is only after the first game's results have fully finished
// and the player then leaves, and only once. Guests remember it on the device.
// Signed-in accounts remember it on the server.
export function shouldShowFirstGameRating({ email, ready, ratingPromptShown }) {
  if (guestRatingPromptShown()) return false;
  if (email) return !ratingPromptShown;
  if (!ready && hasAuthToken()) return false;
  return true;
}
