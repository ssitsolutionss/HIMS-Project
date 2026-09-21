const fs = require('fs');
let emr = fs.readFileSync('public/emr.html', 'utf8');

const wsStart = emr.indexOf('<div class="workspace">');
const wsEnd = emr.indexOf('<!-- Bottom Status Bar -->');

const newWorkspace = 
      <div class="workspace">
          <div class="watermark" id="emrWatermark">
              <i class="fa-solid fa-notes-medical" style="font-size: 4rem; display: block; margin-bottom: 10px;"></i>
              Electronic Medical Record (EMR)
          </div>
          <div id="emrReportContainer" style="width: 100%; height: 100%; display: flex; flex-direction: column;"></div>
      </div>

      <!-- Scripts for EMR Engine -->
      <script src="js/emr_reports.js"></script>
      <script src="js/opd.js"></script>
      <script src="js/ipd.js"></script>
      <script src="js/emr.js"></script>
      
    </div>

    ;
emr = emr.substring(0, wsStart) + newWorkspace + emr.substring(wsEnd);

fs.writeFileSync('public/emr.html', emr);
console.log('emr.html workspace cleared and updated');
