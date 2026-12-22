/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  trailingSlash: true,
  async redirects() {
    return [
      {
        source: "/ops-lab",
        destination: "/test-admin/",
        permanent: false,
      },
      {
        source: "/ops-lab/:path+",
        destination: "/test-admin/:path*/",
        permanent: false,
      },
    ];
  },
  images: {
    unoptimized: true,
  },
};

module.exports = nextConfig;
