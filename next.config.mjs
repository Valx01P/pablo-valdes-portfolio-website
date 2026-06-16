/** @type {import('next').NextConfig} */
const nextConfig = {
  images: {
    // Allow the lower-quality variants we request on the experience/project
    // cards. Those images render small (~373px wide), so heavier compression
    // is invisible but cuts a lot of bytes off the page.
    qualities: [50, 60, 75],
  },
};

export default nextConfig;
