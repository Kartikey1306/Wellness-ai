/** @type {import('next').NextConfig} */
const nextConfig = {
  eslint: {
    ignoreDuringBuilds: true,
  },
  typescript: {
    ignoreBuildErrors: true,
  },
  images: {
    unoptimized: true,
  },
  webpack: (config, { dev, isServer }) => {
    if (!isServer && config.output) {
      config.output.chunkFilename = dev
        ? "static/chunks/[name].js"
        : "static/chunks/[name]-[contenthash:8].js"
    }
    // Suppress "Critical dependency: require used in a way..." from face-api
    config.ignoreWarnings = [
      ...(config.ignoreWarnings ?? []),
      /Critical dependency: require function is used in a way/,
    ]
    return config
  },
  // Ensure next-auth subpaths resolve (some setups need this)
  transpilePackages: ["next-auth"],
}

export default nextConfig
