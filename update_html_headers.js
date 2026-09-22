const fs = require('fs');
let html = fs.readFileSync('public/opd.html', 'utf8');

const targetStr = `                                  <thead style="background: #e0e0e0; position: sticky; top: 0;">
                                      <tr>
                                          <th style="padding: 5px; text-align: left; border: 1px solid #ccc;">Department</th>
                                          <th style="padding: 5px; text-align: center; border: 1px solid #ccc;">UNIT</th>
                                          <th style="padding: 5px; text-align: center; border: 1px solid #ccc; width: 60px;">New - Male</th>
                                          <th style="padding: 5px; text-align: center; border: 1px solid #ccc; width: 60px;">New - Female</th>
                                          <th style="padding: 5px; text-align: center; border: 1px solid #ccc; width: 60px;">Revisit - Male</th>
                                          <th style="padding: 5px; text-align: center; border: 1px solid #ccc; width: 60px;">Revisit - Female</th>
                                          <th style="padding: 5px; text-align: center; border: 1px solid #ccc; width: 85px;">Date - From</th>
                                          <th style="padding: 5px; text-align: center; border: 1px solid #ccc; width: 85px;">Date - To</th>
                                      </tr>
                                  </thead>`;

const newStr = `                                  <thead style="background: #e0e0e0; position: sticky; top: 0;">
                                      <tr>
                                          <th style="padding: 5px; text-align: left; border: 1px solid #ccc;">Department</th>
                                          <th style="padding: 5px; text-align: center; border: 1px solid #ccc; width: 80px;">UNIT</th>
                                          <th style="padding: 5px; text-align: center; border: 1px solid #ccc; width: 45px;">New -<br>Male</th>
                                          <th style="padding: 5px; text-align: center; border: 1px solid #ccc; width: 45px;">New -<br>Female</th>
                                          <th style="padding: 5px; text-align: center; border: 1px solid #ccc; width: 45px;">Revisit -<br>Male</th>
                                          <th style="padding: 5px; text-align: center; border: 1px solid #ccc; width: 45px;">Revisit -<br>Female</th>
                                          <th style="padding: 5px; text-align: center; border: 1px solid #ccc; width: 85px;">Date - From</th>
                                          <th style="padding: 5px; text-align: center; border: 1px solid #ccc; width: 85px;">Date - To</th>
                                      </tr>
                                  </thead>`;

if(html.includes(targetStr)) {
    html = html.replace(targetStr, newStr);
    fs.writeFileSync('public/opd.html', html);
    console.log('Successfully updated opd.html column widths');
} else {
    console.log('Target string not found in opd.html');
}
