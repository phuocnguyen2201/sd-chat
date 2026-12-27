/**
 * Root Index - Bootstrap restores the session and picks the first screen.
 *
 * Rendered here instead of redirected to: when Android reopens the app after
 * Back, a redirect can fire before the router is ready and is lost, leaving a
 * blank screen.
 */
export { default } from './Bootstrap';
