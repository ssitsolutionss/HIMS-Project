const fs = require('fs');

let html = fs.readFileSync('public/opd.html', 'utf8');

// Replace MFWR table headers
const oldMfwrThead = `<thead style="background: #e6e6e6; position: sticky; top: 0; z-index: 10;">
                        <tr>
                            <th style="border: 1px solid #ccc; padding: 5px; text-align: center;">S_No</th>
                            <th style="border: 1px solid #ccc; padding: 5px; text-align: center;">CR No</th>
                            <th style="border: 1px solid #ccc; padding: 5px; text-align: left;">Patient Name</th>
                            <th style="border: 1px solid #ccc; padding: 5px; text-align: center;">Age</th>
                            <th style="border: 1px solid #ccc; padding: 5px; text-align: center;">Sex</th>
                            <th style="border: 1px solid #ccc; padding: 5px; text-align: left;">Guardian Name</th>
                            <th style="border: 1px solid #ccc; padding: 5px; text-align: left;">Address</th>
                            <th style="border: 1px solid #ccc; padding: 5px; text-align: left;">Department</th>
                            <th style="border: 1px solid #ccc; padding: 5px; text-align: center;">Type</th>
                        </tr>
                    </thead>`;
const newMfwrThead = `<thead style="background: #e6e6e6; position: sticky; top: 0; z-index: 10;">
                        <tr>
                            <th style="border: 1px solid #ccc; padding: 5px; text-align: center;">S_No</th>
                            <th style="border: 1px solid #ccc; padding: 5px; text-align: center;">Visit Date</th>
                            <th style="border: 1px solid #ccc; padding: 5px; text-align: center;">CR No</th>
                            <th style="border: 1px solid #ccc; padding: 5px; text-align: left;">Patient Name</th>
                            <th style="border: 1px solid #ccc; padding: 5px; text-align: center;">Age</th>
                            <th style="border: 1px solid #ccc; padding: 5px; text-align: center;">Sex</th>
                            <th style="border: 1px solid #ccc; padding: 5px; text-align: left;">Guardian Name</th>
                            <th style="border: 1px solid #ccc; padding: 5px; text-align: left;">Address</th>
                            <th style="border: 1px solid #ccc; padding: 5px; text-align: left;">Department</th>
                            <th style="border: 1px solid #ccc; padding: 5px; text-align: left;">Unit</th>
                            <th style="border: 1px solid #ccc; padding: 5px; text-align: center;">Type</th>
                        </tr>
                    </thead>`;
html = html.replace(oldMfwrThead, newMfwrThead);

// Replace AWR table headers
const oldAwrThead = `<thead style="background: #e6e6e6; position: sticky; top: 0; z-index: 10;">
                        <tr>
                            <th style="border: 1px solid #ccc; padding: 5px; text-align: center;">S_No</th>
                            <th style="border: 1px solid #ccc; padding: 5px; text-align: center;">Visit Date</th>
                            <th style="border: 1px solid #ccc; padding: 5px; text-align: center;">CR No</th>
                            <th style="border: 1px solid #ccc; padding: 5px; text-align: left;">Patient Name</th>
                            <th style="border: 1px solid #ccc; padding: 5px; text-align: center;">Age</th>
                            <th style="border: 1px solid #ccc; padding: 5px; text-align: center;">Sex</th>
                            <th style="border: 1px solid #ccc; padding: 5px; text-align: left;">Area/Village</th>
                            <th style="border: 1px solid #ccc; padding: 5px; text-align: left;">Address</th>
                            <th style="border: 1px solid #ccc; padding: 5px; text-align: center;">Mobile_No</th>
                            <th style="border: 1px solid #ccc; padding: 5px; text-align: center;">Type</th>
                        </tr>
                    </thead>`;
const newAwrThead = `<thead style="background: #e6e6e6; position: sticky; top: 0; z-index: 10;">
                        <tr>
                            <th style="border: 1px solid #ccc; padding: 5px; text-align: center;">S_No</th>
                            <th style="border: 1px solid #ccc; padding: 5px; text-align: center;">Visit Date</th>
                            <th style="border: 1px solid #ccc; padding: 5px; text-align: center;">CR No</th>
                            <th style="border: 1px solid #ccc; padding: 5px; text-align: left;">Patient Name</th>
                            <th style="border: 1px solid #ccc; padding: 5px; text-align: center;">Age</th>
                            <th style="border: 1px solid #ccc; padding: 5px; text-align: center;">Sex</th>
                            <th style="border: 1px solid #ccc; padding: 5px; text-align: left;">Guardian Name</th>
                            <th style="border: 1px solid #ccc; padding: 5px; text-align: left;">Address</th>
                            <th style="border: 1px solid #ccc; padding: 5px; text-align: left;">Area / City / Village</th>
                            <th style="border: 1px solid #ccc; padding: 5px; text-align: left;">Department</th>
                            <th style="border: 1px solid #ccc; padding: 5px; text-align: left;">Unit</th>
                            <th style="border: 1px solid #ccc; padding: 5px; text-align: center;">Type</th>
                        </tr>
                    </thead>`;
html = html.replace(oldAwrThead, newAwrThead);

fs.writeFileSync('public/opd.html', html);
console.log('Fixed opd.html headers.');
