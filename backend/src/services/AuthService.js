// src/services/AuthService.js
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const { queryWithUser } = require('../../db');

class AuthService {
 constructor() {
 this.currentUser = null;
 this.token = null;
 }

 async authenticate(email, password) {
 try {
 // Get user from database (actif = active users in French)
 const users = await queryWithUser(null,
 'SELECT * FROM users WHERE email = $1 AND status = $2',
 [email, 'actif']
 );

 if (users.length === 0) {
 throw new Error('User not found or not active (status must be "actif")');
 }

 const user = users[0];

 // Verify password
 const validPassword = await bcrypt.compare(password, user.password_hash);
 if (!validPassword) {
 throw new Error('Invalid password');
 }

 // Generate JWT token
 this.token = jwt.sign(
 {
 userId: user.user_id,
 email: user.email,
 grades: user.grades, // Array of grades instead of single role
 cabinetId: user.cabinet_id
 },
 process.env.JWT_SECRET,
 { expiresIn: '8h' }
 );

 this.currentUser = {
 userId: user.user_id,
 prenom: user.prenom,
 nom: user.nom,
 name: `${user.prenom} ${user.nom}`, // Full name
 email: user.email,
 grades: user.grades, // Array instead of single role
 cabinetId: user.cabinet_id
 };

 const gradesDisplay = Array.isArray(user.grades) ? user.grades.join(', ') : user.grades;
 console.log(`\n Authenticated as: ${user.prenom} ${user.nom} (${gradesDisplay})`);
 console.log(`Cabinet ID: ${user.cabinet_id}`);
 console.log(`User ID: ${user.user_id}\n`);

 return { user: this.currentUser, token: this.token };
 } catch (error) {
 console.error('Authentication failed:', error.message);
 return null;
 }
 }

 /**
 * Authenticate backend session from verified JWT token (no password required)
 * Used for syncing web login to backend session
 * @param {Object} tokenData - Decoded JWT token data containing userId, email, grades, cabinetId
 * @returns {Object|null} - { user, token } or null on failure
 */
 async authenticateFromToken(tokenData) {
 try {
 // Verify user still exists and is active in database
 const users = await queryWithUser(null,
 'SELECT * FROM users WHERE user_id = $1 AND status = $2',
 [tokenData.userId, 'actif']
 );

 if (users.length === 0) {
 throw new Error('User not found or not active');
 }

 const user = users[0];

 // Generate new JWT token for backend session
 this.token = jwt.sign(
 {
 userId: user.user_id,
 email: user.email,
 grades: user.grades,
 cabinetId: user.cabinet_id
 },
 process.env.JWT_SECRET,
 { expiresIn: '8h' }
 );

 this.currentUser = {
 userId: user.user_id,
 prenom: user.prenom,
 nom: user.nom,
 name: `${user.prenom} ${user.nom}`,
 email: user.email,
 grades: user.grades,
 cabinetId: user.cabinet_id
 };

 const gradesDisplay = Array.isArray(user.grades) ? user.grades.join(', ') : user.grades;
 console.log(`\n Backend session synced for: ${user.prenom} ${user.nom} (${gradesDisplay})`);
 console.log(`Cabinet ID: ${user.cabinet_id}`);
 console.log(`User ID: ${user.user_id}\n`);

 return { user: this.currentUser, token: this.token };
 } catch (error) {
 console.error('Token-based authentication failed:', error.message);
 return null;
 }
 }

 getCurrentUser() {
 return this.currentUser;
 }

 getUserId() {
 return this.currentUser ? this.currentUser.userId : null;
 }

 getGrades() {
 return this.currentUser ? this.currentUser.grades : [];
 }

 hasGrade(grade) {
 const grades = this.getGrades();
 return Array.isArray(grades) && grades.includes(grade);
 }

 hasAnyGrade(gradesArray) {
 const userGrades = this.getGrades();
 return gradesArray.some(grade => userGrades.includes(grade));
 }

 isAuthenticated() {
 return this.currentUser !== null && this.token !== null;
 }

 logout() {
 this.currentUser = null;
 this.token = null;
 console.log('Logged out successfully');
 }
}

module.exports = { AuthService };