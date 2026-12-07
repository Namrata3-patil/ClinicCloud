// appointments.js - COMPLETE patched file with defensive listeners, caching, and scheduling logic
// Assumes firebase SDK is loaded and firebase.initializeApp(firebaseConfig) has already run.

const auth = firebase.auth();
const db = firebase.firestore();

// Scheduling constants
const SLOT_DURATION_STANDARD = 20;
const SLOT_DURATION_COMPLEX = 45;
const BUFFER_MINS = 5;
const START_HOUR = 9;
const END_HOUR_WEEKDAY = 20;
const END_HOUR_WEEKEND = 14;
const LUNCH_START_HOUR = 13;
const LUNCH_END_HOUR = 14;

// DOM refs (populated on DOMContentLoaded)
let appointmentsList, addAppointmentBtn, appointmentModal, closeAppointmentModal, appointmentForm, appointmentSearch;

// ---------- Defensive helpers (inserted near top) ----------

// ListenerManager: prevents duplicate listeners and provides safe fallback for permission-denied streams
const ListenerManager = (function () {
  const subs = new Map();
  return {
    attach(id, qOrRef, onSnapshotHandler, onErrorHandler) {
      // Unsubscribe existing if present
      if (subs.has(id) && typeof subs.get(id) === 'function') {
        try { subs.get(id)(); } catch (e) { console.warn('unsubscribe error', e); }
        subs.delete(id);
      }

      try {
        const unsub = qOrRef.onSnapshot(onSnapshotHandler, async (err) => {
          console.error(`Listener ${id} failed:`, err && err.code, err && err.message);
          if (onErrorHandler) onErrorHandler(err);
          // fallback to safe get() if qOrRef supports get()
          try {
            if (qOrRef.get) {
              const snap = await qOrRef.get();
              onSnapshotHandler(snap);
            }
          } catch (getErr) {
            console.error('Listener fallback get() failed for', id, getErr && getErr.code, getErr && getErr.message);
          }
        });
        subs.set(id, unsub);
        return unsub;
      } catch (attachErr) {
        console.error('attach error for listener', id, attachErr);
        return () => {};
      }
    },
    detach(id) {
      if (subs.has(id)) {
        try { subs.get(id)(); } catch (e) { console.warn('unsubscribe error', e); }
        subs.delete(id);
      }
    },
    detachAll() {
      for (const id of Array.from(subs.keys())) this.detach(id);
    }
  };
})();

// Cache for migrated/read patient doc (avoid repeated reads)
let cachedPatientDoc = null;
async function getCachedPatientDoc(patientId, currentUser) {
  if (cachedPatientDoc && cachedPatientDoc.id === patientId) return cachedPatientDoc;
  const doc = await readOrMigratePatientDoc(patientId, currentUser);
  if (doc && doc.exists) cachedPatientDoc = doc;
  return doc;
}

// Guarded query factory: returns a query restricted for non-staff users
function guardedAppointmentsQuery(user) {
  const base = db.collection('appointments');
  if (!user) return base.orderBy('date', 'desc').limit(0);
  const isStaff = (user.email && user.email.toLowerCase() === "doctor@clinic.com");
  if (isStaff) return base.orderBy('date', 'desc');
  return base.where('uid', '==', user.uid).orderBy('date', 'desc');
}

// ---------- Utility & formatting ----------
function formatDate(date) {
  return date.toLocaleDateString('en-US', { weekday: 'short', year: 'numeric', month: 'short', day: 'numeric' });
}
function formatTime(date) {
  return date.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
}
function formatDateForInput(date) {
  return date.toISOString().split('T')[0];
}
function getStatusClass(status) {
  switch ((status || '').toLowerCase()) {
    case 'scheduled': return 'status-scheduled';
    case 'confirmed': return 'status-confirmed';
    case 'cancelled': return 'status-cancelled';
    case 'completed': return 'status-completed';
    default: return '';
  }
}

// ---------- Time slot utilities ----------
function updateTimeSlotsDropdown() {
  const dateInput = document.getElementById('appointment-date');
  const timeSelect = document.getElementById('appointment-time');
  if (!dateInput || !timeSelect) return;

  timeSelect.innerHTML = '<option value="">Select Time</option>';
  if (!dateInput.value) return;

  const selectedDate = new Date(dateInput.value + 'T00:00:00');
  const day = selectedDate.getDay();
  const isWeekend = (day === 0 || day === 6);
  const endHour = isWeekend ? END_HOUR_WEEKEND : END_HOUR_WEEKDAY;

  for (let hour = START_HOUR; hour < endHour; hour++) {
    for (let minute = 0; minute < 60; minute += 25) {
      if (hour >= LUNCH_START_HOUR && hour < LUNCH_END_HOUR) continue;
      const timeString = `${hour.toString().padStart(2, '0')}:${minute.toString().padStart(2, '0')}`;
      const option = document.createElement('option');
      option.value = timeString;
      option.textContent = timeString;
      timeSelect.appendChild(option);
    }
  }
}

// ---------- Load patients dropdown (staff only) ----------
function loadPatientsDropdown() {
  const currentUser = firebase.auth().currentUser;
  const patientSelect = document.getElementById('appointment-patient');
  if (!patientSelect) return;
  patientSelect.innerHTML = '<option value="">Select Patient</option>';
  if (!currentUser) return;
  const isStaff = (currentUser.email && currentUser.email.toLowerCase() === "doctor@clinic.com");
  if (!isStaff) return;

  db.collection('patients').get()
    .then(snapshot => {
      snapshot.forEach(doc => {
        const p = doc.data();
        const opt = document.createElement('option');
        opt.value = doc.id;
        opt.textContent = p['full name'] || p.email || doc.id;
        patientSelect.appendChild(opt);
      });
    })
    .catch(err => console.error('Failed to load patients dropdown:', err, err.code));
}

// ---------- Calendar / rendering ----------
function renderAppointmentsFromSnapshot(snapshot) {
  const appointmentsListEl = document.getElementById('appointments-list');
  if (!appointmentsListEl) return;
  appointmentsListEl.innerHTML = '';

  if (!snapshot || snapshot.empty) {
    appointmentsListEl.innerHTML = '<tr><td colspan="5" class="text-center">No appointments found</td></tr>';
    return;
  }

  // Use Promise.all to fetch patient names concurrently and then render deterministically
  const rowPromises = snapshot.docs.map(async doc => {
    try {
      const appt = doc.data();
      if (!appt) return null;
      const patientId = appt.uid;
      let patientName = patientId;
      try {
        const pdoc = await db.collection('patients').doc(patientId).get();
        if (pdoc.exists) patientName = pdoc.data()['full name'] || patientName;
      } catch (e) {
        console.warn('Could not read patient for display', e);
      }
      const dateStr = appt.date && appt.date.toDate ? formatDate(appt.date.toDate()) : '';
      return `<tr><td>${dateStr}</td><td>${patientName}</td><td>${appt.reason || ''}</td><td>${appt.status || ''}</td><td></td></tr>`;
    } catch (err) {
      console.warn('Render appointment error', err);
      return null;
    }
  });

  Promise.all(rowPromises).then(rows => {
    appointmentsListEl.innerHTML = rows.filter(r => r).join('');
  }).catch(e => {
    console.error('Error building appointment rows:', e);
  });
}

function renderWeekCalendar() {
  // placeholder for your calendar UI rendering; keep your existing implementation if present
}

// ---------- Scheduling helpers ----------
async function isSlotFree(startTime, slotDuration) {
  const start = startTime;
  const end = new Date(start.getTime() + (slotDuration + BUFFER_MINS) * 60 * 1000);
  const snap = await db.collection('appointments')
    .where('date', '>=', firebase.firestore.Timestamp.fromDate(start))
    .where('date', '<', firebase.firestore.Timestamp.fromDate(end))
    .get();
  return snap.empty;
}

async function findNextAvailableSlot(requestedTime, slotDuration, maxDaysSearch = 7) {
  const INTERVAL_MINS = slotDuration + BUFFER_MINS;
  let cursor = new Date(requestedTime);
  cursor.setSeconds(0, 0);
  cursor.setMinutes(Math.ceil(cursor.getMinutes() / 5) * 5);

  const searchEnd = new Date(requestedTime.getTime());
  searchEnd.setDate(searchEnd.getDate() + maxDaysSearch);

  while (cursor.getTime() < searchEnd.getTime()) {
    const hour = cursor.getHours();
    const day = cursor.getDay();
    const isWeekend = (day === 0 || day === 6);
    const endHour = isWeekend ? END_HOUR_WEEKEND : END_HOUR_WEEKDAY;

    if (hour < START_HOUR || hour >= endHour || (hour >= LUNCH_START_HOUR && hour < LUNCH_END_HOUR)) {
      if (hour >= endHour) {
        cursor.setDate(cursor.getDate() + 1);
        cursor.setHours(START_HOUR, 0, 0, 0);
      } else if (hour >= LUNCH_START_HOUR && hour < LUNCH_END_HOUR) {
        cursor.setHours(LUNCH_END_HOUR, 0, 0, 0);
      } else {
        cursor.setHours(START_HOUR, 0, 0, 0);
      }
      continue;
    }

    if (await isSlotFree(cursor, slotDuration)) return cursor;
    cursor = new Date(cursor.getTime() + INTERVAL_MINS * 60 * 1000);
  }
  return null;
}

// ---------- Patient read & migration ----------
async function readOrMigratePatientDoc(patientId, currentUser) {
  try {
    console.log('Attempting to read patient doc by UID:', patientId);
    let patientDoc = await db.collection('patients').doc(patientId).get();
    console.log('read by uid, exists?', patientDoc && patientDoc.exists);

    if ((!patientDoc || !patientDoc.exists) && currentUser && currentUser.email) {
      console.log('Patient doc not found by UID. Searching by email to migrate if present...');
      const q = await db.collection('patients').where('email', '==', currentUser.email.toLowerCase()).get();
      if (!q.empty) {
        const oldDoc = q.docs[0];
        console.log('Found old patient doc by email:', oldDoc.id);
        const dataToMigrate = oldDoc.data() || {};
        await db.collection('patients').doc(currentUser.uid).set({
          ...dataToMigrate,
          uid: currentUser.uid,
          'full name': dataToMigrate['full name'] || currentUser.displayName || '',
          email: currentUser.email.toLowerCase()
        }, { merge: true });
        console.log('Migrated patient doc to new uid-based doc:', currentUser.uid);
        patientDoc = await db.collection('patients').doc(currentUser.uid).get();
        console.log('Re-read migrated doc, exists?', patientDoc && patientDoc.exists);
      } else {
        console.log('No patient doc found by email.');
      }
    }
    return patientDoc;
  } catch (err) {
    console.error('Patient doc read/migrate failed:', err, err.code);
    throw err;
  }
}

// ---------- Defensive global handlers ----------
window.addEventListener('unhandledrejection', (ev) => {
  console.error('Unhandled promise rejection:', ev.reason);
});

// prevent duplicate form submits (single global declaration)
let _appointmentSubmitLock = false;

// ---------- DOM ready & main logic ----------
document.addEventListener('DOMContentLoaded', () => {
  appointmentsList = document.getElementById('appointments-list');
  addAppointmentBtn = document.getElementById('add-appointment-btn');
  appointmentModal = document.getElementById('appointment-modal');
  closeAppointmentModal = document.querySelector('#appointment-modal .close-modal');
  appointmentForm = document.getElementById('appointment-form');
  appointmentSearch = document.getElementById('appointment-search');

  const dateInput = document.getElementById('appointment-date');
  if (dateInput) dateInput.addEventListener('change', updateTimeSlotsDropdown);

  if (addAppointmentBtn) {
    addAppointmentBtn.addEventListener('click', () => {
      const dateEl = document.getElementById('appointment-date');
      if (dateEl) dateEl.value = formatDateForInput(new Date());
      updateTimeSlotsDropdown();
      loadPatientsDropdown();
      if (appointmentModal) appointmentModal.style.display = 'flex';
    });
  }

  if (closeAppointmentModal) {
    closeAppointmentModal.addEventListener('click', () => appointmentModal.style.display = 'none');
  }

  window.addEventListener('click', (e) => {
    if (e.target === appointmentModal) appointmentModal.style.display = 'none';
  });

  // Appointment form submit - with submit lock
  if (appointmentForm) {
    appointmentForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (_appointmentSubmitLock) {
        console.warn('Submit locked - ignoring rapid submit');
        return;
      }
      _appointmentSubmitLock = true;

      try {
        // Basic DOM reads
        const appointmentId = (document.getElementById('appointment-id') && document.getElementById('appointment-id').value) || '';
        const dateStr = document.getElementById('appointment-date') && document.getElementById('appointment-date').value;
        const timeStr = document.getElementById('appointment-time') && document.getElementById('appointment-time').value;
        const reason = (document.getElementById('appointment-reason') && document.getElementById('appointment-reason').value) || '';
        const notes = (document.getElementById('appointment-notes') && document.getElementById('appointment-notes').value) || '';
        const status = (document.getElementById('appointment-status') && document.getElementById('appointment-status').value) || 'scheduled';

        // Who is the patient?
        const currentUser = firebase.auth().currentUser;
        let patientId = (document.getElementById('appointment-patient') && document.getElementById('appointment-patient').value) || '';
        if (currentUser && (currentUser.email && currentUser.email.toLowerCase() !== 'doctor@clinic.com')) {
          patientId = currentUser.uid;
        }
        // Log resolved ids for debugging
        console.log('Submitting appointment - resolved patientId:', patientId, 'currentUser:', currentUser && currentUser.uid);

        // Validation
        if (!patientId) {
          alert('No patient selected / signed in.');
          return;
        }
        if (!dateStr || !timeStr) {
          alert('Please choose date and time.');
          return;
        }

        // Build date as Firestore Timestamp (important)
        const dateObj = new Date(`${dateStr}T${timeStr}`);
        if (isNaN(dateObj.getTime())) {
          alert('Invalid date or time format.');
          return;
        }
        const firestoreDate = firebase.firestore.Timestamp.fromDate(dateObj);

        // Optionally check patient doc exists before write (use cached helper)
        try {
          const pdoc = await getCachedPatientDoc(patientId, currentUser);
          console.log('patients doc read ok:', pdoc && pdoc.exists);
          if (!pdoc || !pdoc.exists) {
            console.warn('Patient document not found; aborting save.');
            alert('Patient profile missing. Please complete profile or contact admin.');
            return;
          }
        } catch (patientReadErr) {
          console.error('Error reading patient doc prior to save:', patientReadErr);
          alert('Failed to read patient profile; check console.');
          return;
        }

        // Build payload
        const payload = {
          uid: patientId,
          date: firestoreDate,
          reason,
          notes,
          status,
          'search terms': [ (reason || '').toLowerCase(), (patientId || '').substring(0,8).toLowerCase() ],
          createdAt: firebase.firestore.FieldValue.serverTimestamp(),
          updatedAt: firebase.firestore.FieldValue.serverTimestamp()
        };

        console.log('Final appointment payload (will write):', payload);

        // Write: await the promise so we know the result and can handle UI changes properly.
        if (appointmentId) {
          // update existing
          try {
            await db.collection('appointments').doc(appointmentId).set(payload, { merge: true });
            console.log('Appointment updated (id):', appointmentId);
            alert('Appointment updated successfully.');
          } catch (errUpdate) {
            console.error('Appointment update failed:', errUpdate);
            alert('Update failed: ' + (errUpdate.message || errUpdate.code));
          }
        } else {
          // create new
          try {
            const ref = await db.collection('appointments').add(payload);
            console.log('Appointment created successfully, id=', ref.id);
            alert('Appointment scheduled successfully.');
          } catch (errAdd) {
            console.error('Appointment create failed:', errAdd);
            alert('Create failed: ' + (errAdd.message || errAdd.code));
          }
        }

        // After successful write: refresh UI using guarded query get() or rely on onSnapshot listener
        try {
          const userForRefresh = firebase.auth().currentUser;
          if (userForRefresh) {
            const q = guardedAppointmentsQuery(userForRefresh);
            const snap = await q.get();
            renderAppointmentsFromSnapshot(snap);
          }
        } catch (refreshErr) {
          console.warn('Post-write refresh failed (non-fatal):', refreshErr);
        }

        // Close modal after success
        appointmentModal && (appointmentModal.style.display = 'none');

      } finally {
        // release lock with a short delay to avoid double-submits
        setTimeout(() => { _appointmentSubmitLock = false; }, 600);
      }
    });
  }

  // Attach guarded listener after auth settles
  auth.onAuthStateChanged((user) => {
    console.log('onAuthStateChanged (appointments):', user && user.uid, user && user.email);
    // detach previous listeners
    ListenerManager.detachAll();
    if (user) {
      const q = guardedAppointmentsQuery(user);
      ListenerManager.attach('appointments-main', q, snapshot => {
        renderAppointmentsFromSnapshot(snapshot);
      }, (err) => {
        console.warn('appointments-main listener error:', err && err.code);
      });
    } else {
      if (appointmentsList) appointmentsList.innerHTML = '<tr><td colspan="5">Please sign in</td></tr>';
    }
  });

  // Initial UI update if you want
  // renderWeekCalendar(); // optional: implement your calendar renderer
});
