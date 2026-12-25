// Next.js config for the example. Next's defaults otherwise: Lightpath must work with them.
/** @type {import('next').NextConfig} */
const config = {
  // next dev writes an AGENTS.md into the app by default; this repo has its own agent instructions.
  agentRules: false,
  experimental: { agentUpgrade: false },
};
export default config;
