import { run, fail } from './run.js'

run(process.argv.slice(2)).then(({ report }) => console.log(JSON.stringify(report))).catch(fail)
