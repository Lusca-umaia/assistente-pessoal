import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  experimental: {
    agentFeedback: true,
  },
  // Endereços de antes da reorganização das abas.
  redirects: async () => [
    { source: "/planejar", destination: "/tarefas", permanent: false },
    { source: "/integracoes", destination: "/ajustes", permanent: false },
  ],
};

export default nextConfig;
