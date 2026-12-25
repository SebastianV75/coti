/** Loads the page again from the top, where what changed is: the browser would go back to where the button was. */
export function reloadFromTop(): void {
  window.history.scrollRestoration = "manual";
  window.location.reload();
}
