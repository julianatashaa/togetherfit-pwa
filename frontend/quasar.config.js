module.exports = function () {
  return {
    supportTS: true,

    boot: ['pinia', 'auth'],

    css: ['app.scss'],

    // material-symbols-rounded: the app's icon style (sym_r_* names);
    // material-icons stays for icon names not yet moved over.
    extras: ['material-symbols-rounded', 'material-icons'],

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
      plugins: []
    },

    animations: []
  }
}
