'use client';

import React, { useState } from 'react';
import { Topbar } from '@/components/Topbar';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { Table, TableHead, Th, TableBody, Tr, Td } from '@/components/ui/Table';
import { Modal } from '@/components/ui/Modal';
import { Input, Select } from '@/components/ui/Input';
import { MOCK_USERS, type MockUser } from '@/lib/mock';

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
}

export default function AdminUsersPage() {
  const [users,      setUsers]      = useState<MockUser[]>(MOCK_USERS);
  const [showModal,  setShowModal]  = useState(false);
  const [newName,    setNewName]    = useState('');
  const [newEmail,   setNewEmail]   = useState('');
  const [newRole,    setNewRole]    = useState<'admin' | 'user'>('user');

  const handleAdd = () => {
    if (!newName || !newEmail) return;
    const next: MockUser = {
      id:        users.length + 1,
      name:      newName,
      email:     newEmail,
      role:      newRole,
      screeners: 0,
      createdAt: new Date().toISOString(),
    };
    setUsers((prev) => [...prev, next]);
    setNewName(''); setNewEmail(''); setNewRole('user');
    setShowModal(false);
  };

  const handleDelete = (id: number) => setUsers((prev) => prev.filter((u) => u.id !== id));

  return (
    <>
      <Topbar
        title="Users"
        subtitle={`${users.length} registered`}
        actions={
          <Button size="sm" onClick={() => setShowModal(true)}>
            <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
              <path d="M12 5v14M5 12h14" strokeLinecap="round" />
            </svg>
            Add User
          </Button>
        }
      />

      <div className="p-6">
        <Card>
          <Table>
            <TableHead>
              <Th>Name</Th>
              <Th>Email</Th>
              <Th>Role</Th>
              <Th>Screeners</Th>
              <Th>Joined</Th>
              <Th></Th>
            </TableHead>
            <TableBody>
              {users.map((u) => (
                <Tr key={u.id}>
                  <Td>
                    <div className="flex items-center gap-2.5">
                      <div className="w-7 h-7 rounded-full bg-indigo-600/20 border border-indigo-500/20 flex items-center justify-center shrink-0">
                        <span className="text-xs font-semibold text-indigo-400">{u.name.charAt(0)}</span>
                      </div>
                      <span className="font-medium">{u.name}</span>
                    </div>
                  </Td>
                  <Td><span className="text-[var(--text-muted)] text-xs">{u.email}</span></Td>
                  <Td><Badge variant={u.role === 'admin' ? 'admin' : 'user'}>{u.role}</Badge></Td>
                  <Td>{u.screeners}</Td>
                  <Td><span className="text-xs text-[var(--text-muted)]">{formatDate(u.createdAt)}</span></Td>
                  <Td>
                    <Button
                      variant="danger"
                      size="sm"
                      onClick={() => handleDelete(u.id)}
                    >
                      Delete
                    </Button>
                  </Td>
                </Tr>
              ))}
            </TableBody>
          </Table>
        </Card>
      </div>

      <Modal
        open={showModal}
        onClose={() => setShowModal(false)}
        title="Add User"
        footer={
          <>
            <Button variant="ghost" onClick={() => setShowModal(false)}>Cancel</Button>
            <Button onClick={handleAdd}>Add User</Button>
          </>
        }
      >
        <div className="space-y-4">
          <Input label="Name"  value={newName}  onChange={(e) => setNewName(e.target.value)}  placeholder="Alice" />
          <Input label="Email" type="email" value={newEmail} onChange={(e) => setNewEmail(e.target.value)} placeholder="alice@example.com" />
          <Select label="Role" value={newRole} onChange={(e) => setNewRole(e.target.value as 'admin' | 'user')}>
            <option value="user">User</option>
            <option value="admin">Admin</option>
          </Select>
        </div>
      </Modal>
    </>
  );
}
