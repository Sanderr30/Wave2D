// Serve as /wave2d/wave2d-config.js when the site is ready for login.
window.WAVE2D_CONFIG = {
  apiBase: "/api/wave2d",
  loginPath: "/auth/login?returnTo=%2Fwave2d%2F",
  // logoutPath: "/auth/logout", // Same-origin sign-out page, if supported
  progress: false, // enable only after connecting progress.load and progress.save
};
