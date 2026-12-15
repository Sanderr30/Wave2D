// Optional runtime integration; no external requests in the default setup.
// This file can be mounted into the static container without rebuilding.
window.WAVE2D_CONFIG = { mockItmoId: true, menuExperiments: true, menuTests: false };
// Example for the professor's same-origin backend:
// { apiBase: '/api/wave2d', loginPath: '/auth/login', logoutPath: '/auth/logout', assistant: true, exam: true }
// Optional split deployment: classroomApiBase: "https://rooms.example.edu/api/classroom"
