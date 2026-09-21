const fs = require('fs');

const opd = fs.readFileSync('public/opd.html', 'utf8');
let emr = fs.readFileSync('public/emr.html', 'utf8');

// find modal css in opd
const startIndex = opd.indexOf('/* Window Overlay */');
const endIndex = opd.indexOf('</style>');

if (startIndex !== -1 && endIndex !== -1) {
    const modalCSS = opd.substring(startIndex, endIndex);
    emr = emr.replace('</style>', '\n    ' + modalCSS + '\n    </style>');
    fs.writeFileSync('public/emr.html', emr);
    console.log('CSS injected!');
} else {
    console.log('Could not find CSS boundaries');
}
