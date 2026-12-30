class ForbidNamespaceFallbackPlugin {
  apply(compiler) {
    compiler.hooks.thisCompilation.tap(this.constructor.name, compilation => {
      compilation.hooks.additionalTreeRuntimeRequirements.tap(this.constructor.name,
        (chunk, runtimeRequirements) => {
          if (/__webpack_require__/.test([...runtimeRequirements])) {
            compilation.errors.push(
              new Error(`${chunk.name}: imported namespace must be used as obj.prop and not as a standalone object.`)
            );
          }
        },
      );
    });
  }
}

module.exports = ForbidNamespaceFallbackPlugin;
