import React, { useState, useEffect } from 'react';
import {
  UserCircle,
  Mail,
  Phone,
  Shield,
  Lock,
  Save,
  KeyRound,
  CheckCircle2,
  BookOpen,
  BookmarkCheck,
  AlertTriangle,
  Receipt,
  Calendar,
  Sparkles,
  Camera,
  Hash
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { authApi } from '../../services/api';
import Card from '../../components/common/Card';
import Button from '../../components/common/Button';
import Badge from '../../components/common/Badge';
import LoadingSpinner from '../../components/common/LoadingSpinner';

export const Profile = () => {
  const { user, updateUser } = useAuth();
  const toast = useToast();

  // Profile Form State
  const [profileData, setProfileData] = useState({
    name: user?.name || '',
    phone: user?.phone || '',
    profile_image: user?.profile_image || '',
  });
  const [savingProfile, setSavingProfile] = useState(false);

  // Borrowing Stats State
  const [stats, setStats] = useState(null);
  const [loadingStats, setLoadingStats] = useState(true);

  // Password Form State
  const [passwordData, setPasswordData] = useState({
    currentPassword: '',
    newPassword: '',
    confirmNewPassword: '',
  });
  const [savingPassword, setSavingPassword] = useState(false);

  useEffect(() => {
    if (user) {
      setProfileData({
        name: user.name || '',
        phone: user.phone || '',
        profile_image: user.profile_image || '',
      });
    }
  }, [user]);

  const fetchStats = async () => {
    try {
      setLoadingStats(true);
      const res = await authApi.getProfileStats();
      if (res.data?.success) {
        setStats(res.data.stats);
      }
    } catch {
      // Non-blocking
    } finally {
      setLoadingStats(false);
    }
  };

  useEffect(() => {
    fetchStats();
  }, []);

  const handleProfileSubmit = async (e) => {
    e.preventDefault();
    if (!profileData.name.trim()) {
      toast.error('Student name cannot be empty');
      return;
    }

    try {
      setSavingProfile(true);
      const res = await authApi.updateProfile({
        name: profileData.name,
        phone: profileData.phone,
        profile_image: profileData.profile_image,
      });
      if (res.data?.success) {
        updateUser(res.data.user);
        toast.success('Student profile records updated successfully');
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to update profile');
    } finally {
      setSavingProfile(false);
    }
  };

  const handlePasswordSubmit = async (e) => {
    e.preventDefault();
    if (passwordData.newPassword !== passwordData.confirmNewPassword) {
      toast.error('New passwords do not match');
      return;
    }
    if (passwordData.newPassword.length < 6) {
      toast.error('Password must be at least 6 characters');
      return;
    }

    try {
      setSavingPassword(true);
      const res = await authApi.changePassword({
        currentPassword: passwordData.currentPassword,
        newPassword: passwordData.newPassword,
      });
      if (res.data?.success) {
        toast.success('Password changed successfully');
        setPasswordData({
          currentPassword: '',
          newPassword: '',
          confirmNewPassword: '',
        });
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to change password');
    } finally {
      setSavingPassword(false);
    }
  };

  return (
    <div className="space-y-6 max-w-5xl mx-auto animate-fade-in pb-16">
      <div>
        <h1 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white tracking-tight flex items-center gap-2">
          <UserCircle className="w-7 h-7 text-brand-600 dark:text-brand-400" />
          <span>Student Profile & Borrowing Account</span>
        </h1>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
          Review your institutional credentials, manage contact details, and inspect circulation statistics
        </p>
      </div>

      {/* Borrowing Statistics Banner */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs flex flex-col justify-between">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
            Total Borrowed
          </span>
          <p className="text-xl font-black text-slate-900 dark:text-white mt-1">
            {loadingStats ? '—' : stats?.totalBorrows ?? 0}
          </p>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs flex flex-col justify-between">
          <span className="text-[10px] font-bold uppercase tracking-wider text-brand-500">
            Active Loans
          </span>
          <p className="text-xl font-black text-brand-600 dark:text-brand-400 mt-1">
            {loadingStats ? '—' : stats?.currentlyBorrowed ?? 0}
          </p>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs flex flex-col justify-between">
          <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-500">
            Returned
          </span>
          <p className="text-xl font-black text-emerald-600 dark:text-emerald-400 mt-1">
            {loadingStats ? '—' : stats?.returnedBooks ?? 0}
          </p>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs flex flex-col justify-between">
          <span className="text-[10px] font-bold uppercase tracking-wider text-rose-500">
            Overdue
          </span>
          <p className="text-xl font-black text-rose-600 dark:text-rose-400 mt-1">
            {loadingStats ? '—' : stats?.overdueBooks ?? 0}
          </p>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs flex flex-col justify-between">
          <span className="text-[10px] font-bold uppercase tracking-wider text-amber-500">
            Pending Dues
          </span>
          <p className="text-xl font-black text-amber-600 dark:text-amber-400 mt-1">
            {loadingStats ? '—' : `₹${(stats?.pendingFines || 0).toFixed(2)}`}
          </p>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs flex flex-col justify-between">
          <span className="text-[10px] font-bold uppercase tracking-wider text-purple-500">
            Reservations
          </span>
          <p className="text-xl font-black text-purple-600 dark:text-purple-400 mt-1">
            {loadingStats ? '—' : stats?.activeReservations ?? 0}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {/* Left Column: Member Card */}
        <div className="md:col-span-1 space-y-4">
          <div className="p-6 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-sm text-center flex flex-col items-center">
            <div className="relative mb-3 group">
              {profileData.profile_image ? (
                <img
                  src={profileData.profile_image}
                  alt={user?.name}
                  className="w-24 h-24 rounded-3xl object-cover shadow-lg border-2 border-brand-500/30"
                />
              ) : (
                <div className="w-24 h-24 rounded-3xl bg-gradient-to-tr from-brand-600 to-indigo-500 text-white font-black text-3xl flex items-center justify-center shadow-lg shadow-brand-500/20">
                  {user?.name?.charAt(0).toUpperCase()}
                </div>
              )}
            </div>

            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              {user?.name}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {user?.email}
            </p>

            <div className="mt-3 flex items-center gap-2">
              <Badge status={user?.role} size="sm" />
              <span className="text-[10px] font-bold text-slate-400 bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded-full flex items-center gap-1">
                <Hash className="w-3 h-3" />
                ID #{user?.id}
              </span>
            </div>

            <div className="w-full mt-6 pt-4 border-t border-slate-100 dark:border-slate-800 text-left text-xs space-y-2.5">
              <div className="flex justify-between items-center text-slate-500">
                <span>Account Status:</span>
                <span className="font-semibold text-emerald-600 bg-emerald-500/10 px-2 py-0.5 rounded-md">
                  {user?.status || 'ACTIVE'}
                </span>
              </div>
              <div className="flex justify-between items-center text-slate-500">
                <span>Role / Privileges:</span>
                <span className="font-semibold text-slate-700 dark:text-slate-300">
                  {user?.role === 'ADMIN' ? 'Staff Librarian' : 'Student Reader'}
                </span>
              </div>
              <div className="flex justify-between items-center text-slate-500">
                <span>Member Since:</span>
                <span className="font-medium text-slate-700 dark:text-slate-300">
                  {user?.created_at ? new Date(user.created_at).toLocaleDateString() : 'Active Member'}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Right Column: Update Forms */}
        <div className="md:col-span-2 space-y-6">
          {/* Personal Info Form */}
          <Card
            title="Personal Details"
            subtitle="Update your name, contact phone, and optional profile avatar image"
          >
            <form onSubmit={handleProfileSubmit} className="space-y-4 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Full Name *
                </label>
                <input
                  type="text"
                  required
                  value={profileData.name}
                  onChange={(e) =>
                    setProfileData((prev) => ({ ...prev, name: e.target.value }))
                  }
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-brand-500"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Email Address (Institutional ID)
                </label>
                <input
                  type="email"
                  disabled
                  value={user?.email || ''}
                  className="w-full px-3 py-2 bg-slate-100 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-500 cursor-not-allowed"
                />
                <span className="text-[10px] text-slate-400 mt-1 block">
                  Institutional identifier is immutable and verified by administrative systems.
                </span>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Phone Number
                </label>
                <input
                  type="tel"
                  value={profileData.phone}
                  onChange={(e) =>
                    setProfileData((prev) => ({ ...prev, phone: e.target.value }))
                  }
                  placeholder="+91 98765 43210"
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-brand-500"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Profile Avatar Image URL (Optional)
                </label>
                <input
                  type="url"
                  value={profileData.profile_image}
                  onChange={(e) =>
                    setProfileData((prev) => ({ ...prev, profile_image: e.target.value }))
                  }
                  placeholder="https://images.unsplash.com/photo-..."
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-brand-500"
                />
              </div>

              <div className="flex justify-end pt-2">
                <Button
                  type="submit"
                  variant="primary"
                  size="sm"
                  icon={Save}
                  isLoading={savingProfile}
                >
                  Save Profile Details
                </Button>
              </div>
            </form>
          </Card>

          {/* Change Password Form */}
          <Card
            title="Change Account Password"
            subtitle="Ensure your account uses a secure password with at least 6 characters"
          >
            <form onSubmit={handlePasswordSubmit} className="space-y-4 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Current Password *
                </label>
                <input
                  type="password"
                  required
                  value={passwordData.currentPassword}
                  onChange={(e) =>
                    setPasswordData((prev) => ({
                      ...prev,
                      currentPassword: e.target.value,
                    }))
                  }
                  placeholder="••••••••"
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-brand-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    New Password *
                  </label>
                  <input
                    type="password"
                    required
                    value={passwordData.newPassword}
                    onChange={(e) =>
                      setPasswordData((prev) => ({
                        ...prev,
                        newPassword: e.target.value,
                      }))
                    }
                    placeholder="Min 6 characters"
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-brand-500"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Confirm New Password *
                  </label>
                  <input
                    type="password"
                    required
                    value={passwordData.confirmNewPassword}
                    onChange={(e) =>
                      setPasswordData((prev) => ({
                        ...prev,
                        confirmNewPassword: e.target.value,
                      }))
                    }
                    placeholder="Repeat new password"
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-brand-500"
                  />
                </div>
              </div>

              <div className="flex justify-end pt-2">
                <Button
                  type="submit"
                  variant="secondary"
                  size="sm"
                  icon={KeyRound}
                  isLoading={savingPassword}
                >
                  Update Password
                </Button>
              </div>
            </form>
          </Card>
        </div>
      </div>
    </div>
  );
};

export default Profile;
