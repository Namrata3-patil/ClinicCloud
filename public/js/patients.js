// js/patients.js (DEFINITIVE FINAL VERSION - Corrected Execution Order)

document.addEventListener('DOMContentLoaded', () => {
    if (typeof firebase === 'undefined') {
        console.error('Firebase is not defined. Check that firebase SDK is loaded before this file.');
        return;
    }

    // --- DOM Elements ---
    const patientsList = document.getElementById('patients-list');
    const addPatientBtn = document.getElementById('add-patient-btn');
    const patientModal = document.getElementById('patient-modal');
    const closeModal = document.querySelector('.close-modal');
    const patientForm = document.getElementById('patient-form');
    const patientSearch = document.getElementById('patient-search');
    const patientIdInput = document.getElementById('pid'); // The hidden PID field

    const db = firebase.firestore();
    const auth = firebase.auth(); 

    // --- Helper Functions (Start of Definitions) ---
    function openModal() { patientModal.style.display = 'flex'; }
    function closeModalFn() { patientModal.style.display = 'none'; }
    
    // ----------------------------------------------------
    // CRITICAL FIX: attachActionButtons Definition (MUST BE FIRST)
    // ----------------------------------------------------
    function attachActionButtons() {
        document.querySelectorAll('.edit-patient').forEach(btn => {
            btn.onclick = (e) => editPatient(e.currentTarget.dataset.id);
        });
        document.querySelectorAll('.delete-patient').forEach(btn => {
            btn.onclick = (e) => deletePatient(e.currentTarget.dataset.id);
        });
    }

    // ----------------------------------------------------
    // LOAD PATIENTS FUNCTION (Handles Doctor/Patient View)
    // ----------------------------------------------------
    function loadPatients(searchTerm = '') {
        const user = firebase.auth().currentUser;
        if (!user) return; 

        const userRole = user.email === "doctor@clinic.com" ? "staff" : "patient";
        
        // 🛑 CRITICAL FIX: Patient View (Single Document Read)
        if (userRole === "patient") {
            db.collection('patients').doc(user.uid).get().then(doc => {
                patientsList.innerHTML = '';
                if (doc.exists) {
                    const patient = doc.data();
                    const patientId = doc.id;
                    
                    // Create and render the single row for the patient's view
                    const tr = document.createElement('tr');
                    tr.innerHTML = `
                        <td>${patientId.substring(0, 8)}</td>
                        <td>${patient['full name'] || 'N/A'}</td>
                        <td>${patient.phone || 'N/A'}</td>
                        <td>${patient.email || 'N/A'}</td>
                        <td>${patient.dob || 'N/A'}</td>
                        <td>${patient.gender || 'N/A'}</td>
                        <td>${patient.address || 'N/A'}</td>
                        <td>${patient.medicalhistory || 'N/A'}</td>
                        <td>${patient.allergies || 'N/A'}</td>
                        <td class="action-btns">
                            <button class="btn-secondary action-btn edit-patient" data-id="${patientId}">
                                <i class="fas fa-edit"></i> Edit
                            </button>
                        </td>
                    `;
                    patientsList.appendChild(tr);
                    attachActionButtons(); // <-- Now correctly defined
                } else {
                     patientsList.innerHTML = `<tr><td colspan="10" class="text-center">Your profile data is missing. Please fill out the form above.</td></tr>`;
                }
            }).catch(err => {
                console.error('Error loading patient self-profile:', err);
                patientsList.innerHTML = `<tr><td colspan="10" class="text-center">Error loading patient data.</td></tr>`;
            });

            return; // EXIT the function for patients
        }
        
        // --- Doctor/Staff View (Unfiltered Collection Query) ---
        let query = db.collection('patients').orderBy('createdAt', 'desc');

        if (searchTerm && searchTerm.trim() !== '') {
            query = query.where('search terms', 'array-contains', searchTerm.toLowerCase());
        }

        query.get().then(snapshot => {
            patientsList.innerHTML = '';
            if (snapshot.empty) {
                patientsList.innerHTML = `<tr><td colspan="10" class="text-center">No patients found</td></tr>`;
                return;
            }
            
            snapshot.forEach(doc => {
                const patient = doc.data();
                const patientId = doc.id; 
                const tr = document.createElement('tr');
                tr.innerHTML = `
                    <td>${patientId.substring(0, 8)}</td>
                    <td>${patient['full name'] || 'N/A'}</td>
                    <td>${patient.phone || 'N/A'}</td>
                    <td>${patient.email || 'N/A'}</td>
                    <td>${patient.dob || 'N/A'}</td>
                    <td>${patient.gender || 'N/A'}</td>
                    <td>${patient.address || 'N/A'}</td>
                    <td>${patient.medicalhistory || 'N/A'}</td>
                    <td>${patient.allergies || 'N/A'}</td>
                    <td class="action-btns">
                        <button class="btn-secondary action-btn edit-patient" data-id="${patientId}">
                            <i class="fas fa-edit"></i> Edit
                        </button>
                        <button class="btn-danger action-btn delete-patient" data-id="${patientId}">
                            <i class="fas fa-trash"></i> Delete
                        </button>
                    </td>
                `;
                patientsList.appendChild(tr);
            });
            attachActionButtons(); // <-- Now correctly defined
            
        }).catch(err => {
            console.error('Error loading patients:', err);
            patientsList.innerHTML = `<tr><td colspan="10" class="text-center">Error loading patients</td></tr>`;
        });
    }

    // ----------------------------------------------------
    // EDIT PATIENT FUNCTION (Loads data into modal)
    // ----------------------------------------------------
    function editPatient(patientId = null) {
        const modalTitle = document.getElementById('modal-title');
        
        if (patientId) {
            modalTitle.textContent = 'Update Your Profile'; 
            patientIdInput.value = patientId; 
            patientForm.reset(); 

            db.collection('patients').doc(patientId).get()
                .then(doc => {
                    if (!doc.exists) {
                        patientForm.reset(); 
                        openModal();
                        return;
                    }
                    const patient = doc.data();
                    
                    // Autofill logic
                    document.getElementById('fullName').value = patient['full name'] || '';
                    document.getElementById('dob').value = patient.dob || '';
                    document.getElementById('gender').value = patient.gender || '';
                    document.getElementById('email').value = patient.email || '';
                    document.getElementById('phone').value = patient.phone || '';
                    document.getElementById('address').value = patient.address || '';
                    document.getElementById('medicalHistory').value = patient.medicalhistory || '';
                    document.getElementById('allergies').value = patient.allergies || '';
                    openModal();
                })
                .catch(err => {
                    console.error('Error fetching patient:', err);
                    alert('Error opening patient for edit: ' + err.message);
                });

        } else {
            modalTitle.textContent = 'Add New Patient';
            patientIdInput.value = '';
            patientForm.reset();
            openModal();
        }
    }
    
    // ----------------------------------------------------
    // SAVE PATIENT FUNCTION (Uses SET/MERGE)
    // ----------------------------------------------------
    patientForm.addEventListener('submit', e => {
        e.preventDefault();
        try {
            const patientId = patientIdInput.value; 
            
            // Collect form data
            const fullName = document.getElementById('fullName').value.trim();
            const dob = document.getElementById('dob').value;
            const gender = document.getElementById('gender').value;
            const email = document.getElementById('email').value.trim();
            const phone = document.getElementById('phone').value.trim();
            const address = document.getElementById('address').value.trim();
            const medicalHistory = document.getElementById('medicalHistory').value.trim();
            const allergies = document.getElementById('allergies').value.trim();

            // build searchTerms
            const searchTerms = [fullName, phone.replace(/\D/g, ''), email]
                .filter(Boolean)
                .map(s => s.toLowerCase());

            // CRITICAL: Map form variables (camelCase) to DB field names (lowercase/spaced)
            const patientData = {
                'full name': fullName, 
                dob,
                gender,
                email,
                phone,
                address,
                medicalhistory: medicalHistory, 
                allergies,
                'search terms': searchTerms,
                updatedAt: firebase.firestore.FieldValue.serverTimestamp()
            };

            if (patientId) {
                // --- PATH 1: UPDATE/CREATE (Patient/Doctor edits existing record) ---
                // FIX: Use set with merge: true for robustness
                db.collection('patients').doc(patientId).set(patientData, { merge: true }) 
                    .then(() => {
                        alert('Profile updated successfully');
                        closeModalFn();
                        loadPatients();
                        
                        // Also update the essential fields in /users for synchronization
                        db.collection('users').doc(patientId).set({
                            name: fullName,
                            dob: dob,
                            gender: gender,
                            phone: phone
                        }, { merge: true }).catch(err => console.error("Failed to sync /users profile:", err));
                    })
                    .catch(err => {
                        console.error('Error updating patient:', err);
                        alert('Error updating patient: Missing or insufficient permissions.');
                    });
            } else {
                // --- PATH 2: CREATE (Doctor adds new external patient) ---
                patientData.createdAt = firebase.firestore.FieldValue.serverTimestamp();
                db.collection('patients').add(patientData)
                    .then(() => {
                        alert('Patient added successfully');
                        closeModalFn();
                        loadPatients();
                    })
                    .catch(err => {
                        console.error('Error adding patient:', err);
                        alert('Error adding patient: Missing or insufficient permissions.');
                    });
            }
        } catch (err) {
            console.error('Unexpected error on submit:', err);
            alert('Unexpected error: ' + err.message);
        }
    });

    // ----------------------------------------------------
    // DELETE FUNCTION
    // ----------------------------------------------------
    function deletePatient(patientId) {
        if (!confirm('Are you sure you want to delete this patient?')) return;
        db.collection('patients').doc(patientId).delete()
            .then(() => {
                alert('Patient deleted successfully');
                loadPatients();
            })
            .catch(err => {
                console.error('Error deleting patient:', err);
                alert('Error deleting patient: ' + err.message);
            });
    }

    // ----------------------------------------------------
    // INITIALIZATION (CRITICAL FLOW)
    // ----------------------------------------------------
    auth.onAuthStateChanged(user => {
        if (!user) return; 

        const userRole = user.email === "doctor@clinic.com" ? "staff" : "patient";
        
        if (userRole === "patient") {
            // PATIENT: Auto-trigger self-profile edit and load single row
            editPatient(user.uid); 
            if (addPatientBtn) addPatientBtn.style.display = 'none';
            // Load the single row view table data
            loadPatients(); 
        } else {
            // DOCTOR/STAFF: Load the full table
            loadPatients();
            // Attach listeners for the 'Add Patient' button (which is visible)
            if (addPatientBtn) addPatientBtn.addEventListener('click', () => editPatient());
        }
    });

    // UI event handlers (outside of auth check)
    if (closeModal) closeModal.addEventListener('click', closeModalFn);
    window.addEventListener('click', e => { if (e.target === patientModal) closeModalFn(); });
    if (patientSearch) patientSearch.addEventListener('input', e => loadPatients(e.target.value));
});