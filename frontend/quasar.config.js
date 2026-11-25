module.exports = function () {
  return {
    supportTS: true,

    boot: ['pinia', 'auth'],

    css: ['app.scss'],

    // The app's one icon style: Material Symbols Rounded (sym_r_* names).
    extras: ['material-symbols-rounded'],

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
      iconSet: 'material-symbols-rounded',
      config: {},
      plugins: ['Notify']
    },

    animations: []
  }
}
