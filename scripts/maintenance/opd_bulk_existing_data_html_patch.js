const fs = require('fs');
let html = fs.readFileSync('public/opd.html', 'utf8');

const targetStr = `                    <!-- Right Panel: Existing OPD Data (Read Only) -->
                    <div style="flex: 1; min-width: 400px; background: #f5f5f5; border: 1px solid #aaa; display: flex; flex-direction: column; overflow: hidden; opacity: 0.9;">
                        <div style="background: #666; color: white; padding: 5px 10px; font-weight: bold; font-size: 12px; display: flex; justify-content: space-between; align-items: center; flex-shrink: 0;">
                            <span>RIGHT PANEL - Existing Hospital OPD Data (Read Only)</span>
                            <button onclick="fetchExistingOPDData()" style="padding: 2px 8px; background: #888; color: white; border: 1px solid #555; border-radius: 3px; cursor: pointer; font-size: 11px;"><i class="fa-solid fa-arrows-rotate"></i> Refresh</button>
                        </div>
                        <div style="flex: 1; overflow-y: auto;">
                            <table style="width: 100%; border-collapse: collapse; font-size: 11px; color: #555;">
                                <thead style="background: #d0d0d0; position: sticky; top: 0;">
                                    <tr>
                                        <th style="padding: 5px; border: 1px solid #bbb;">S.No.</th>
                                        <th style="padding: 5px; text-align: left; border: 1px solid #bbb;">Patient Name</th>
                                        <th style="padding: 5px; border: 1px solid #bbb;">Patient ID</th>
                                        <th style="padding: 5px; border: 1px solid #bbb;">Age/Sex</th>
                                        <th style="padding: 5px; text-align: left; border: 1px solid #bbb;">Dept/Unit</th>
                                        <th style="padding: 5px; border: 1px solid #bbb;">Visit Type</th>
                                        <th style="padding: 5px; border: 1px solid #bbb;">Date</th>
                                    </tr>
                                </thead>
                                <tbody id="bulkExistingDataBody">
                                    <tr><td colspan="7" style="text-align: center; padding: 10px;">Click Refresh to load...</td></tr>
                                </tbody>
                            </table>
                        </div>
                    </div>`;

const newStr = `                    <!-- Right Panel: Existing OPD Data (Read Only) -->
                    <div style="flex: 1; min-width: 400px; background: #f5f5f5; border: 1px solid #aaa; display: flex; flex-direction: column; overflow: hidden; opacity: 0.9;">
                        <div style="background: #666; color: white; padding: 5px 10px; font-weight: bold; font-size: 12px; display: flex; justify-content: space-between; align-items: center; flex-shrink: 0;">
                            <span>RIGHT PANEL - DEPARTMENT-WISE OPD ENTRY STATUS (Read Only)</span>
                            <button onclick="fetchExistingOPDData()" style="padding: 2px 8px; background: #888; color: white; border: 1px solid #555; border-radius: 3px; cursor: pointer; font-size: 11px;"><i class="fa-solid fa-arrows-rotate"></i> Refresh</button>
                        </div>
                        <div style="flex: 1; overflow-y: auto;">
                            <table style="width: 100%; border-collapse: collapse; font-size: 11px; color: #555;">
                                <thead style="background: #d0d0d0; position: sticky; top: 0;">
                                    <tr>
                                        <th style="padding: 5px; text-align: left; border: 1px solid #bbb;">Department</th>
                                        <th style="padding: 5px; text-align: center; border: 1px solid #bbb;">Unit</th>
                                        <th style="padding: 5px; text-align: center; border: 1px solid #bbb;">New Male</th>
                                        <th style="padding: 5px; text-align: center; border: 1px solid #bbb;">New Female</th>
                                        <th style="padding: 5px; text-align: center; border: 1px solid #bbb;">Revisit Male</th>
                                        <th style="padding: 5px; text-align: center; border: 1px solid #bbb;">Revisit Female</th>
                                        <th style="padding: 5px; text-align: center; border: 1px solid #bbb;">Total</th>
                                    </tr>
                                </thead>
                                <tbody id="bulkExistingDataBody">
                                    <tr><td colspan="7" style="text-align: center; padding: 10px;">Click Refresh to load...</td></tr>
                                </tbody>
                            </table>
                        </div>
                    </div>`;

if(html.includes(targetStr)) {
    html = html.replace(targetStr, newStr);
    fs.writeFileSync('public/opd.html', html);
    console.log('Successfully updated opd.html right panel');
} else {
    console.log('Target string not found in opd.html');
}
