const path = require('path');
const webpack = require('webpack');

module.exports = {
  entry: './src/index.tsx',
  output: {
    path: path.resolve(__dirname, 'dist'),
    filename: 'main.js',
    libraryTarget: 'commonjs',
  },
  resolve: {
    extensions: ['.ts', '.tsx', '.js', '.jsx', '.css'],
  },
  externals: {
    react: 'react',
    'react-dom': 'react-dom',
    'react-intl': 'react-intl',
    redux: 'redux',
    'react-redux': 'react-redux',
    'react-router-dom': 'react-router-dom',
    'prop-types': 'prop-types',
    '@mattermost/shared/components/tooltip': '@mattermost/shared/components/tooltip',
  },
  module: {
    rules: [
      {
        test: /\.tsx?$/,
        use: 'babel-loader',
        exclude: /node_modules/,
      },
      {
        test: /\.css$/,
        use: ['style-loader', 'css-loader'],
      },
    ],
  },
  plugins: [
    new webpack.DefinePlugin({
      'process.env.NODE_ENV': JSON.stringify(process.env.NODE_ENV || 'production'),
    }),
  ],
  mode: 'production',
};
