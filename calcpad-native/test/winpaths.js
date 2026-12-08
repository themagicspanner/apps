// The Windows path rules in main.js, tried on any system: the page's '/' paths in, Windows
// paths out, and the names Windows will not have
const fs = require('fs'), path = require('path');
const src = fs.readFileSync(path.join(__dirname, '..', 'main.js'), 'utf8');
const block = /\/\/ <winpaths>([^]*?)\/\/ <\/winpaths>/.exec(src)[1];
const make = (WIN, p) => new Function('WIN', 'path', block + '\nreturn { toNative, toPage, dirArgs, winBad, samePath, within };')(WIN, p);
const w = make(true, path.win32), l = make(false, path.posix);
let fails = 0;
const is = (got, want, m) => { const ok = JSON.stringify(got) === JSON.stringify(want); console.log((ok ? 'ok   ' : 'FAIL ') + m + (ok ? '' : ': ' + JSON.stringify(got))); if (!ok) fails++; };
is(w.toPage('C:\\Users\\me\\Job 6'), 'C:/Users/me/Job 6', 'a picked folder goes to the page written with /');
is(w.toNative('C:/Users/me/Job 6/Calcs/Deck'), 'C:\\Users\\me\\Job 6\\Calcs\\Deck', 'and a folder in it comes back as a Windows path');
is(w.toNative(w.toPage('C:\\Users\\me\\Job 6')), path.win32.resolve('C:\\Users\\me\\Job 6'), 'there and back is the path Windows gave');
is(w.toPage('D:\\'), 'D:', 'a whole drive');
is(w.toNative('D:'), 'D:\\', 'comes back as the drive');
is(w.toNative('D:/Jobs'), 'D:\\Jobs', 'and a folder on it');
is(w.toNative(w.toPage('\\\\server\\share\\Jobs\\A')), path.win32.resolve('\\\\server\\share\\Jobs\\A'), 'a folder on a network share, there and back');
is(w.toNative(w.toPage('\\\\server\\share\\')), path.win32.resolve('\\\\server\\share\\'), 'a whole network share, there and back');
is(w.toNative('C:/Jobs/A/Sub/..') !== path.win32.resolve('C:/Jobs/A/Sub/..'), true, 'a path by way of .. is not tidied into one that would pass');
is(w.dirArgs('move', ['C:/a', 'x.calc.html', 'C:/a/b', 'x.calc.html']), ['C:\\a', 'x.calc.html', 'C:\\a\\b', 'x.calc.html'], 'a move: both folders are turned, the names are not');
is(w.dirArgs('write', ['C:/a', 'x.calc.html', '<p>a/b</p>']), ['C:\\a', 'x.calc.html', '<p>a/b</p>'], 'a write: the file\'s text is left alone');
is(w.within('C:\\a\\b', 'C:\\a') && !w.within('C:\\ab', 'C:\\a') && w.within('D:\\x', 'D:\\'), true, 'a folder inside a picked folder is told from one beside it');
is(['a?.calc.html', 'a:b.calc.html', 'x.', 'x ', 'CON', 'nul.calc.html', 'com1', 'a|b', 'a*'].map(w.winBad), Array(9).fill(true), 'names Windows will not have are refused');
is(['A.calc.html', 'Deck slab (rev 2)', 'console.calc.html', 'x.y.md.html', 'été.png'].map(w.winBad), Array(5).fill(false), 'ordinary names pass');
is(w.samePath('C:\\A\\b.calc.html', 'c:\\a\\B.calc.html'), true, 'capitals do not make a different file on Windows');
is([l.toNative('/home/me/Job'), l.toPage('/home/me/Job'), l.winBad('a?.calc.html'), l.samePath('/a/B', '/a/b')], ['/home/me/Job', '/home/me/Job', false, false], 'on Linux nothing is changed');
console.log(fails ? fails + ' FAILED' : 'ALL PASSED');
process.exit(fails ? 1 : 0);
