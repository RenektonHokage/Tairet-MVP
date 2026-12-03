"""Small contracts for the in-process Auth double, used only with the synthetic gateway."""
import unittest
import base64
import json
from runtime import ROOT  # install the same local fixture module paths as the supervisor
from gateway import Sessions
from fixtures import OWNER, STAFF


class SessionBoundaries(unittest.TestCase):
    def setUp(self):
        self.sessions=Sessions({"ownerId":"00000000-0000-4000-8000-000000000011",
                                "staffId":"00000000-0000-4000-8000-000000000012"})

    def login(self, account, **extra):
        return self.sessions.apply("POST","/auth/v1/token",{"grant_type":["password"]},{},
                                   {"email":account[0],"password":account[1],**extra})

    def test_password_selects_user_and_a_login_cannot_choose_a_role_or_other_subject(self):
        self.assertEqual(self.login((STAFF[0],OWNER[1]))[0],400)
        code,session=self.login(STAFF,role="owner",id="00000000-0000-4000-8000-000000000011")
        self.assertEqual(code,200)
        self.assertEqual(session["user"]["id"],"00000000-0000-4000-8000-000000000012")
        self.assertEqual(session["user"]["role"],"authenticated")

    def test_rotated_or_signed_out_sessions_cannot_read_or_renew(self):
        _,session=self.login(OWNER)
        refresh=lambda key:self.sessions.apply("POST","/auth/v1/token",{"grant_type":["refresh_token"]},{},{"refresh_token":key})
        def who(access):return self.sessions.apply("GET","/auth/v1/user",{},{"Authorization":"Bearer "+access},{})[0]
        code,new=refresh(session["refresh_token"])
        self.assertEqual(code,200)
        def claims(s):
            payload=s["access_token"].split(".")[1]
            return json.loads(base64.urlsafe_b64decode(payload+"="*(-len(payload)%4)))
        first,renewed=claims(session),claims(new)
        self.assertEqual(first["session_id"],renewed["session_id"])
        self.assertNotEqual(first["jti"],renewed["jti"])
        self.assertNotEqual(first["session_id"],claims(self.login(OWNER)[1])["session_id"])
        self.assertEqual(who(session["access_token"]),401)
        self.assertEqual(refresh(session["refresh_token"])[0],400)
        self.assertEqual(who(new["access_token"]),200)
        _,different=self.login(STAFF)
        self.assertEqual(self.sessions.apply("POST","/auth/v1/logout",{},{"Authorization":"Bearer "+new["access_token"]},{})[0],204)
        self.assertEqual(who(new["access_token"]),401)
        self.assertEqual(refresh(new["refresh_token"])[0],400)
        self.assertEqual(who(different["access_token"]),200)


if __name__=="__main__":
    unittest.main()
