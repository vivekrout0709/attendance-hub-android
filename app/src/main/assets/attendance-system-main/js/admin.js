import { db } from "./firebase.js";
import { readCache, writeCache, clearCache } from "./cache.js";
import { doc, getDoc, getDocs, collection, setDoc, deleteDoc, query, where, orderBy, writeBatch, serverTimestamp } from "https://www.gstatic.com/firebasejs/12.8.0/firebase-firestore.js";

const uid = localStorage.getItem("uid");
if (!uid) { location.replace("index.html"); throw new Error("No session"); }

const DAYS = ["Monday","Tuesday","Wednesday","Thursday","Friday","Saturday","Sunday"];
const sectionName = document.getElementById("sectionName");
const sectionSelect = document.getElementById("sectionSelect");
const timetableSection = document.getElementById("timetableSection");
const timetableEditor = document.getElementById("timetableEditor");
const sectionStatus = document.getElementById("sectionStatus");
const attendanceSectionSelect = document.getElementById("attendanceSectionSelect");
const attendanceStudentSelect = document.getElementById("attendanceStudentSelect");
const attendanceSubjectSelect = document.getElementById("attendanceSubjectSelect");
const adjustmentEmpty = document.getElementById("adjustmentEmpty");
const adjustmentEditor = document.getElementById("adjustmentEditor");
const adjustedPresentInput = document.getElementById("adjustedPresent");
const adjustedTotalInput = document.getElementById("adjustedTotal");
const adjustmentStatus = document.getElementById("adjustmentStatus");
const saveAdjustmentButton = document.getElementById("saveAdjustmentButton");

let currentData = {};
let adjustmentStudents = [];
let selectedAdjustmentStudent = null;
let selectedAdjustmentSummary = { present: 0, total: 0 };

async function verifyAdmin(){
  const snap = await getDoc(doc(db,"users",uid));
  if(!snap.exists() || snap.data().role !== "admin"){
    localStorage.clear(); location.replace("index.html"); throw new Error("Not admin");
  }
  localStorage.setItem("admin","true");
}

async function loadSections(){
  let sections=readCache("sections",5*60*1000);
  if(!sections){
    const snap=await getDocs(collection(db,"timetables"));
    sections=snap.docs.map(d=>d.id).sort((a,b)=>a.localeCompare(b));
    writeCache("sections",sections);
  }
  [sectionSelect,timetableSection,attendanceSectionSelect].forEach(sel=>{
    const value=sel.value;
    sel.innerHTML='<option value="">Select section</option>';
    sections.forEach(s=>sel.insertAdjacentHTML("beforeend",`<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`));
    if(sections.includes(value)) sel.value=value;
  });
  if(sectionSelect.value) sectionName.value=sectionSelect.value;
  if(!timetableSection.value && sectionSelect.value) timetableSection.value=sectionSelect.value;
  renderEditor(currentData);
}

function escapeHtml(v){return String(v??"").replace(/[&<>'"]/g,ch=>({"&":"&amp;","<":"&lt;",">":"&gt;","'":"&#39;","\"":"&quot;"}[ch]));}

function normalizeAttendanceSubject(name){
  return String(name || "").split(" ")[0].trim().toUpperCase();
}

function setAdjustmentStatus(message="", type=""){
  if(!adjustmentStatus) return;
  adjustmentStatus.textContent=message;
  adjustmentStatus.className=`admin-status adjustment-status${type?` status-${type}`:""}`;
}

function showAdjustmentEmpty(message){
  if(adjustmentEmpty){adjustmentEmpty.hidden=false;adjustmentEmpty.textContent=message;}
  if(adjustmentEditor) adjustmentEditor.hidden=true;
}

function updateAdjustmentPreview(){
  if(!adjustedPresentInput || !adjustedTotalInput) return false;
  const presentText=adjustedPresentInput.value.trim();
  const totalText=adjustedTotalInput.value.trim();
  const present=Number(presentText);
  const total=Number(totalText);
  const valid=presentText!=="" && totalText!=="" && Number.isSafeInteger(present) && Number.isSafeInteger(total) && present>=0 && total>=0 && present<=total;
  const percentage=total>0 && Number.isFinite(present)?(present/total)*100:0;
  const percentLabel=`${Math.round(percentage)}%`;
  const preview=document.getElementById("adjustmentPreview");
  const currentPercent=document.getElementById("adjustmentCurrentPercent");
  const fill=document.getElementById("adjustmentProgressFill");
  const validation=document.getElementById("adjustmentValidation");
  const previewBox=document.querySelector(".adjustment-preview");
  if(preview) preview.textContent=percentLabel;
  if(currentPercent) currentPercent.textContent=percentLabel;
  if(fill) fill.style.width=`${Math.max(0,Math.min(100,percentage))}%`;
  if(previewBox) previewBox.classList.toggle("is-invalid",!valid);
  if(validation){
    validation.textContent=!presentText || !totalText
      ? "Enter both class counts to preview the updated percentage."
      : !Number.isSafeInteger(present) || !Number.isSafeInteger(total) || present<0 || total<0
        ? "Use whole numbers of 0 or more."
        : present>total
          ? "Attended classes cannot be greater than total classes."
          : "Counts are valid. Save to update the student's attendance insights.";
  }
  if(saveAdjustmentButton) saveAdjustmentButton.disabled=!valid;
  return valid;
}


// =====================================================
// INDIVIDUAL STUDENT ATTENDANCE ADJUSTMENT
// =====================================================

window.loadAdjustmentStudents=async()=>{
  const section=attendanceSectionSelect?.value || "";
  adjustmentStudents=[];
  selectedAdjustmentStudent=null;
  if(attendanceStudentSelect){
    attendanceStudentSelect.innerHTML='<option value="">Loading students…</option>';
    attendanceStudentSelect.disabled=true;
  }
  if(attendanceSubjectSelect){
    attendanceSubjectSelect.innerHTML='<option value="">Select a student first</option>';
    attendanceSubjectSelect.disabled=true;
  }
  setAdjustmentStatus("");
  if(!section){
    if(attendanceStudentSelect) attendanceStudentSelect.innerHTML='<option value="">Select a section first</option>';
    showAdjustmentEmpty("Choose a section, student and subject to edit attendance.");
    return;
  }

  showAdjustmentEmpty(`Loading students in ${section}…`);
  try{
    // Query only the selected section; exclude non-student profiles defensively.
    const studentsSnap=await getDocs(query(collection(db,"users"),where("section","==",section),orderBy("name","asc")));
    adjustmentStudents=studentsSnap.docs
      .map(studentDoc=>({uid:studentDoc.id,...studentDoc.data()}))
      .filter(student=>student.role==="student" && String(student.roll||"").trim());

    if(!attendanceStudentSelect) return;
    attendanceStudentSelect.innerHTML='<option value="">Select student</option>';
    adjustmentStudents.forEach(student=>{
      const option=document.createElement("option");
      option.value=student.uid;
      option.textContent=`${student.name || "Student"} · ${student.roll}`;
      attendanceStudentSelect.appendChild(option);
    });
    attendanceStudentSelect.disabled=adjustmentStudents.length===0;

    if(!adjustmentStudents.length){
      showAdjustmentEmpty(`No student accounts were found in section ${section}.`);
      return;
    }

    attendanceStudentSelect.value=adjustmentStudents[0].uid;
    await window.loadSelectedStudentAttendance();
  }catch(error){
    console.error("Student list loading error:",error);
    if(attendanceStudentSelect) attendanceStudentSelect.innerHTML='<option value="">Unable to load students</option>';
    showAdjustmentEmpty("Unable to load students. Check Firestore permissions and try again.");
    setAdjustmentStatus(error.message || "Unable to load students.","error");
  }
};

window.loadSelectedStudentAttendance=async()=>{
  const student=adjustmentStudents.find(item=>item.uid===attendanceStudentSelect?.value);
  selectedAdjustmentStudent=student || null;
  if(!student){
    if(attendanceSubjectSelect){attendanceSubjectSelect.innerHTML='<option value="">Select a student first</option>';attendanceSubjectSelect.disabled=true;}
    showAdjustmentEmpty("Select a student to load their subjects.");
    return;
  }

  showAdjustmentEmpty(`Loading attendance for ${student.name || student.roll}…`);
  setAdjustmentStatus("");
  try{
    const timetableSectionKey=String(student.section||attendanceSectionSelect.value).trim().toUpperCase();
    let timetableData=readCache(`timetable:${timetableSectionKey}`,5*60*1000);
    const [summarySnap,timetableSnapshot]=await Promise.all([
      getDocs(collection(db,"attendanceSummary",String(student.roll).trim(),"subjects")),
      timetableData ? Promise.resolve(null) : getDoc(doc(db,"timetables",timetableSectionKey))
    ]);
    if(!timetableData){
      timetableData=timetableSnapshot?.exists()?timetableSnapshot.data():null;
      if(timetableData) writeCache(`timetable:${timetableSectionKey}`,timetableData);
    }

    const subjectOptions=new Map();
    if(timetableData){
      const timetable=timetableData || {};
      DAYS.forEach(day=>{
        (Array.isArray(timetable[day])?timetable[day]:[]).forEach(item=>{
          const label=String(item?.subject||"").trim();
          const key=normalizeAttendanceSubject(label);
          if(key && !subjectOptions.has(key)) subjectOptions.set(key,label);
        });
      });
    }
    summarySnap.forEach(subjectDoc=>{
      const key=normalizeAttendanceSubject(subjectDoc.id);
      if(key && !subjectOptions.has(key)) subjectOptions.set(key,subjectDoc.id);
    });

    if(!attendanceSubjectSelect) return;
    attendanceSubjectSelect.innerHTML='<option value="">Select subject</option>';
    [...subjectOptions.entries()].sort((a,b)=>a[1].localeCompare(b[1])).forEach(([key,label])=>{
      const option=document.createElement("option");
      option.value=key;
      option.textContent=label===key?label:`${label} (${key})`;
      attendanceSubjectSelect.appendChild(option);
    });
    attendanceSubjectSelect.disabled=subjectOptions.size===0;

    const name=document.getElementById("adjustmentStudentName");
    const meta=document.getElementById("adjustmentStudentMeta");
    const avatar=document.getElementById("adjustmentAvatar");
    if(name) name.textContent=student.name || "Student";
    if(meta) meta.textContent=`${student.roll} · ${student.section || attendanceSectionSelect.value}`;
    if(avatar) avatar.textContent=String(student.name||student.roll||"S").trim().charAt(0).toUpperCase();

    if(!subjectOptions.size){
      showAdjustmentEmpty("No subjects were found. Add subjects to this section's timetable first.");
      return;
    }
    if(adjustmentEmpty) adjustmentEmpty.hidden=true;
    if(adjustmentEditor) adjustmentEditor.hidden=false;
    attendanceSubjectSelect.value=attendanceSubjectSelect.options[1]?.value || "";
    await window.loadSelectedSubjectCounts();
  }catch(error){
    console.error("Student attendance loading error:",error);
    showAdjustmentEmpty("Unable to load this student's attendance. Please try again.");
    setAdjustmentStatus(error.message || "Unable to load student attendance.","error");
  }
};

window.loadSelectedSubjectCounts=async()=>{
  const student=selectedAdjustmentStudent;
  const subject=attendanceSubjectSelect?.value || "";
  if(!student || !subject){
    showAdjustmentEmpty("Select a student and subject to edit attendance.");
    return;
  }
  try{
    const summarySnap=await getDoc(doc(db,"attendanceSummary",String(student.roll).trim(),"subjects",subject));
    const data=summarySnap.exists()?summarySnap.data():{};
    selectedAdjustmentSummary={
      present:Number(data.present||0),
      total:Number(data.total||0)
    };
    if(adjustedPresentInput) adjustedPresentInput.value=String(selectedAdjustmentSummary.present);
    if(adjustedTotalInput) adjustedTotalInput.value=String(selectedAdjustmentSummary.total);
    if(adjustmentEmpty) adjustmentEmpty.hidden=true;
    if(adjustmentEditor) adjustmentEditor.hidden=false;
    updateAdjustmentPreview();
    setAdjustmentStatus(summarySnap.exists()?"Current saved counts loaded.":"No summary exists for this subject yet. Enter the starting counts.");
  }catch(error){
    console.error("Subject summary loading error:",error);
    setAdjustmentStatus(error.message || "Unable to load subject counts.","error");
  }
};

window.saveStudentAttendance=async()=>{
  const student=selectedAdjustmentStudent;
  const subject=attendanceSubjectSelect?.value || "";
  if(!student || !subject){setAdjustmentStatus("Select a student and subject first.","error");return;}
  if(!updateAdjustmentPreview()){
    setAdjustmentStatus("Please enter valid counts. Attended classes cannot exceed total classes.","error");
    return;
  }

  const present=Number(adjustedPresentInput.value);
  const total=Number(adjustedTotalInput.value);
  if(saveAdjustmentButton) saveAdjustmentButton.disabled=true;
  setAdjustmentStatus("Saving attendance changes…");
  try{
    const summaryRef=doc(db,"attendanceSummary",String(student.roll).trim(),"subjects",subject);
    await setDoc(summaryRef,{
      present,
      total,
      adminAdjusted:true,
      updatedAt:serverTimestamp(),
      updatedBy:uid
    },{merge:true});

    selectedAdjustmentSummary={present,total};
    updateAdjustmentPreview();
    setAdjustmentStatus(`Saved ${present}/${total} for ${student.name || student.roll} · ${subject}.`,"success");
  }catch(error){
    console.error("Admin attendance update error:",error);
    setAdjustmentStatus(error.message || "Unable to save attendance. Check Firestore permissions.","error");
    if(saveAdjustmentButton) saveAdjustmentButton.disabled=false;
  }
};

adjustedPresentInput?.addEventListener("input",updateAdjustmentPreview);
adjustedTotalInput?.addEventListener("input",updateAdjustmentPreview);

window.syncSectionSelectors=()=>{
  if(timetableSection.value) sectionSelect.value=timetableSection.value;
  if(sectionSelect.value) sectionName.value=sectionSelect.value;
};

window.saveSection=async()=>{
  const section=sectionName.value.trim().toUpperCase();
  if(!section){alert("Enter a section name");return;}
  const ref=doc(db,"timetables",section);
  const snap=await getDoc(ref);
  if(snap.exists()){
    alert("Section already exists. You can edit its timetable below.");
  }else{
    const empty={}; DAYS.forEach(day=>empty[day]=[]);
    await setDoc(ref,{...empty,updatedAt:new Date(),updatedBy:uid});
    clearCache("sections");
    clearCache(`timetable:${section}`);
    clearCache(`studentTimetable:${section}`);
    alert(`Section ${section} created.`);
  }
  sectionSelect.value=section;timetableSection.value=section;currentData={};
  await loadTimetable(); await loadSections();
  sectionSelect.value=section;timetableSection.value=section;
  if(attendanceSectionSelect){attendanceSectionSelect.value=section;await window.loadAdjustmentStudents();}
};

window.deleteSection=async()=>{
  const section=sectionSelect.value || sectionName.value.trim().toUpperCase();
  if(!section){alert("Select a section first");return;}
  if(!confirm(`Delete timetable section ${section}? Existing student profiles will keep their section.`)) return;
  await deleteDoc(doc(db,"timetables",section));
  clearCache("sections");
  clearCache(`timetable:${section}`);
    clearCache(`studentTimetable:${section}`);
  currentData={}; timetableEditor.innerHTML=""; sectionName.value="";
  await loadSections();
  await window.loadAdjustmentStudents();
  alert(`Section ${section} deleted.`);
};

function renderEditor(data={}){
  timetableEditor.innerHTML=DAYS.map(day=>{
    const items=Array.isArray(data[day])?data[day]:[];
    return `<div class="day-block" data-day="${day}">
      <div class="day-head"><h4>${day}</h4><button type="button" class="mini-btn" onclick="addClassRow('${day}')">＋ Add class</button></div>
      <div class="day-rows" id="rows-${day}">
        ${items.map(item=>rowHtml(day,item.subject,item.time)).join("")}
      </div>
    </div>`;
  }).join("");
}
function rowHtml(day,subject="",time=""){
  return `<div class="class-row"><input class="subject-input" placeholder="Subject" value="${escapeHtml(subject)}"><input class="time-input" placeholder="Time e.g. 10:00 AM" value="${escapeHtml(time)}"><button type="button" class="remove-btn" onclick="this.parentElement.remove()">✕</button></div>`;
}
window.addClassRow=(day)=>document.getElementById(`rows-${day}`).insertAdjacentHTML("beforeend",rowHtml(day));

window.loadTimetable=async()=>{
  const section=timetableSection.value || sectionSelect.value;
  if(!section){timetableEditor.innerHTML='<div class="admin-empty">Select a section to edit its timetable.</div>';return;}
  sectionSelect.value=section;timetableSection.value=section;sectionName.value=section;
  let cached=readCache(`timetable:${section}`,5*60*1000);
  if(!cached){
    const snap=await getDoc(doc(db,"timetables",section));
    cached=snap.exists()?snap.data():{};
    if(snap.exists()) writeCache(`timetable:${section}`,cached);
  }
  currentData=cached || {};
  renderEditor(currentData);
  sectionStatus.textContent=Object.keys(currentData).length?`Editing ${section}`:`No timetable found for ${section}`;
};

window.saveTimetable=async()=>{
  const section=timetableSection.value || sectionSelect.value;
  if(!section){alert("Select a section first");return;}
  const data={};
  for(const day of DAYS){
    data[day]=[...document.querySelectorAll(`#rows-${day} .class-row`)].map(row=>({
      subject:row.querySelector(".subject-input").value.trim(),
      time:row.querySelector(".time-input").value.trim()
    })).filter(x=>x.subject);
  }
  await setDoc(doc(db,"timetables",section),{...data,updatedAt:new Date(),updatedBy:uid},{merge:true});
  writeCache(`timetable:${section}`,{...data,updatedAt:new Date(),updatedBy:uid});
  clearCache(`studentTimetable:${section}`);
  currentData=data; alert(`Timetable saved for ${section}.`);
};

window.toggleHolidayMode=()=>{
  const range=document.querySelector("input[name='mode']:checked")?.value === "range";
  document.getElementById("endDate").style.display=range?"block":"none";
};

function dateList(start,end){
  const out=[]; let d=new Date(`${start}T00:00:00`); const last=new Date(`${end}T00:00:00`);
  while(d<=last){out.push(`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`);d.setDate(d.getDate()+1);}
  return out;
}

window.saveHoliday=async()=>{
  const mode=document.querySelector("input[name='mode']:checked")?.value||"single";
  const start=document.getElementById("startDate").value;
  const end=document.getElementById("endDate").value;
  const reason=document.getElementById("reason").value.trim();
  if(!start){alert("Select a start date");return;}
  if(mode==='range' && (!end || end<start)){alert("Select a valid end date");return;}
  const dates=mode==='range'?dateList(start,end):[start];
  for(let offset=0;offset<dates.length;offset+=450){
    const batch=writeBatch(db);
    dates.slice(offset,offset+450).forEach(date=>{
      batch.set(doc(db,"holidays",date),{type:"single",reason,createdBy:uid,createdAt:new Date()});
    });
    await batch.commit();
  }
  clearCache("holidays");
  alert(mode==='range'?`Holiday saved for ${dates.length} days.`:"Holiday saved!");
};

window.deleteHoliday=async()=>{
  const mode=document.querySelector("input[name='mode']:checked")?.value||"single";
  const start=document.getElementById("startDate").value;
  const end=document.getElementById("endDate").value;
  if(!start){alert("Select the date to delete");return;}
  if(mode==='range' && (!end || end<start)){alert("Select a valid end date");return;}
  const dates=mode==='range'?dateList(start,end):[start];
  for(let offset=0;offset<dates.length;offset+=450){
    const batch=writeBatch(db);
    dates.slice(offset,offset+450).forEach(date=>batch.delete(doc(db,"holidays",date)));
    await batch.commit();
  }
  clearCache("holidays");
  alert("Holiday deleted.");
};

(async()=>{
  try{
    await verifyAdmin();
    await loadSections();
    renderEditor({});
    if(attendanceSectionSelect && !attendanceSectionSelect.value && attendanceSectionSelect.options.length>1){
      attendanceSectionSelect.selectedIndex=1;
    }
    await window.loadAdjustmentStudents();
  }catch(err){console.error(err);}
})();
