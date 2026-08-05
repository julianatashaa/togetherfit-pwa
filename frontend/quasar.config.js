module.exports = function () {
  return {
    supportTS: true,

    boot: ['pinia', 'auth'],

    css: ['app.scss'],

    extras: ['material-icons'],

    build: {
      target: {
        browser: ['es2020'],
        node: 'es2020'
      }
    },

    devServer: {
      open: false,
      port: 8080
    },

    framework: {
      config: {},
      plugins: []
    },

    animations: []
  }
}
