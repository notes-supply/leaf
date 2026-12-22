export {}
const result = await Bun.build({ entrypoints: ['main.ts'], outdir: 'dist', target: 'browser', minify: true })
if (!result.success) throw new AggregateError(result.logs)
for (const file of ['index.html', 'yard.css']) await Bun.write('dist/' + file, Bun.file(file))
