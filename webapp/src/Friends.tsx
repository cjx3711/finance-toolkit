import {
  Box,
  Button,
  CircularProgress,
  Container,
  Stack,
  styled,
  TextField,
  Typography,
} from "@mui/material";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { AccountState, useUserAccounts } from "./hooks/useAccounts";
import { decimalsFor, formatMinorAmount } from "./currencyMinor";
import { friendName, SplitSmartFriend } from "./splitsmartApi";

const FriendRow = styled(Box)(({ theme }) => ({
  padding: "0.5rem",
  display: "flex",
  flexDirection: "row",
  justifyContent: "space-between",
  alignItems: "center",
  gap: 10,
  border: `1px solid ${theme.palette.divider}`,
}));
export function Friends() {
  const [friends, setFriends] = useState<SplitSmartFriend[] | null>(null);
  const [search, setSearch] = useState("");
  const navigate = useNavigate();
  const { accountState, loadUserAccounts, currencyDecimals } =
    useUserAccounts();
  useEffect(() => {
    async function checkUserAccount() {
      if (accountState !== AccountState.SET) {
        if (!(await loadUserAccounts())) {
          navigate("/");
        }
      }
      return true;
    }
    checkUserAccount();
  }, [accountState, loadUserAccounts, navigate]);

  useEffect(() => {
    fetch("/api/splitsmart/friends", {
      method: "GET",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${localStorage.getItem("splitsmartAPIKey")}`,
      },
    })
      .then((res) => res.json())
      .then((data) => {
        const friends = (data.friends ?? []) as SplitSmartFriend[];
        // Sort by the largest single-currency balance. Comparing across
        // currencies would need a rate; this only needs an ordering.
        friends.sort((a, b) => {
          const aBalance = a.balances[0]?.amountMinor || 0;
          const bBalance = b.balances[0]?.amountMinor || 0;
          return bBalance - aBalance;
        });
        setFriends(friends);
      });
  }, []);

  return (
    <Container component="main" sx={{ mt: 8, mb: 2 }} maxWidth="sm">
      <Typography variant="h2" component="h1" gutterBottom>
        Friends
      </Typography>
      <Typography variant="h5" component="h2" gutterBottom>
        {"Select who you want to transfer transactions for."}
      </Typography>
      <TextField
        label="Search friends"
        variant="outlined"
        size="small"
        fullWidth
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        sx={{ mb: 1 }}
      />
      <Stack padding={2} spacing={1}>
        {friends === null ? (
          <Box sx={{ display: "flex", justifyContent: "center", mt: 4 }}>
            <CircularProgress />
          </Box>
        ) : friends.filter((friend) => {
          return friendName(friend).toLowerCase().includes(search.toLowerCase());
        }).map((friend) => (
          <FriendRow key={friend.id}>
            <Typography variant="body1" component="p">
              {friendName(friend)}
              {friend.balances.length > 0 && (
                <Box
                  component="span"
                  sx={{
                    color: "text.secondary",
                    marginLeft: "0.5rem",
                  }}>
                  (
                  {friend.balances
                    .map(
                      (balance) =>
                        `${formatMinorAmount(
                          balance.amountMinor,
                          decimalsFor(balance.currencyCode, currencyDecimals)
                        )} ${balance.currencyCode}`
                    )
                    .join(", ")}
                  )
                </Box>
              )}
            </Typography>
            <Button
              variant="contained"
              color="primary"
              size="small"
              onClick={() => {
                navigate(`/friend/${friend.id}`);
              }}>
              Next
            </Button>
          </FriendRow>
        ))}
      </Stack>
    </Container>
  );
}
