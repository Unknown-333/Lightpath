// The accuracy audit's Next.js app (scripts/accuracy/README.md section 5). Next's defaults, except:
/** @type {import('next').NextConfig} */
const config = {
  // StrictMode renders every component twice in development on purpose; the marks count one render.
  reactStrictMode: false,
  // next dev writes an AGENTS.md into the app by default.
  agentRules: false,
  experimental: { agentUpgrade: false },
};
export default config;
