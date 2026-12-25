// Bundles the Fastify app with webpack 5 and Babel's TypeScript preset: one CommonJS file with every
// dependency inside and an external .map next to it. Run: node webpack.config.mjs
import { fileURLToPath } from 'node:url';
import webpack from 'webpack';

const here = fileURLToPath(new URL('.', import.meta.url));

const config = {
  mode: 'development',
  context: here,
  target: 'node22',
  entry: './fastify/server.ts',
  output: { path: `${here}dist/webpack`, filename: 'server.cjs' },
  devtool: 'source-map',
  resolve: {
    extensions: ['.ts', '.js'],
    // The sources import `../shared/checkout.ts`, as type stripping needs.
    extensionAlias: { '.js': ['.ts', '.js'] },
  },
  module: {
    rules: [
      {
        test: /\.ts$/,
        exclude: /node_modules/,
        // `cwd` so Babel finds the preset here when webpack runs from another folder.
        use: { loader: 'babel-loader', options: { cwd: here, presets: ['@babel/preset-typescript'] } },
      },
    ],
  },
};
export default config;

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  webpack(config, (err, stats) => {
    if (err || stats?.hasErrors()) {
      console.error(err ?? stats?.toString('errors-only'));
      process.exit(1);
    }
  });
}
